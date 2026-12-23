import { Component, HostListener, DestroyRef, inject, output, signal } from '@angular/core';
import { SessionService } from '../../core/services/session.service';
import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';

export interface ConfiguracionHistorica {
    maximoBytes?: number;
    habilitada: boolean;
    version: number;
    limiteFilas: number;
}

interface Resumen {
    corporacion: string | null;
    anio: number | null;
    total: number;
    localizados: number;
    pendientesRnd: number;
    incompletos: number;
    duplicados: number;
    excluidos: number;
}

interface Detalle {
    total: number;
    pagina: number;
    paginas: number;
    filas: {fila: number; corporacion: string; anio: number | null; categoria: string;
        campo: string; valor: string; detalle: string; cruce: string}[];
}

interface Trabajo {
    id: string;
    archivo: string;
    estado: 'OCUPADO' | 'PROCESANDO' | 'PREVIO' | 'CONFIRMANDO' | 'CONFIRMADO' | 'ERROR';
    mensaje: string;
    total: number;
    procesadas: number;
    resumen: Resumen | null;
    grupos: Resumen[] | null;
    nuevas: number;
    ampliaciones: number;
}

interface Estado extends ConfiguracionHistorica {
    maximoBytes: number;
    pendientes: number;
    trabajo: Trabajo | null;
}

@Component({
    selector: 'app-historico',
    imports: [DecimalPipe],
    templateUrl: './historico.html',
    styleUrl: './historico.css'
})
export class HistoricoPage {
    private readonly http = inject(HttpClient);
    private readonly destroy = inject(DestroyRef);
    private espera?: number;
    readonly desactivada = output<void>();
    readonly estado = signal<Estado | null>(null);
    readonly accion = signal('');
    readonly error = signal('');
    readonly acepta = signal(false);
    readonly archivo = signal<File | null>(null);

    readonly categorias = ['Filas del archivo', 'Localizadas en RND', 'Pendientes RND', 'Datos insuficientes', 'Duplicadas', 'Faltas administrativas'];
    readonly filtro = signal('Advertencias');
    readonly detalle = signal<Detalle | null>(null);
    readonly esperando = signal(false);
    private consulta?: Subscription;
    corporaciones: string[] = [];
    anios: number[] = [];
    corporacion = '';
    anio = '';

    revisar(t: Trabajo, categoria = this.filtro(), pagina = 1) {
        this.consulta?.unsubscribe();
        this.detalle.set(null);
        this.filtro.set(categoria);
        this.esperando.set(true);
        this.error.set('');
        const params = { pagina, categoria: categoria === this.categorias[0] ? '' : categoria,
            corporacion: this.corporacion, anio: this.anio };
        this.consulta = this.http.get<Detalle>('api/historico/' + t.id + '/detalle', { params })
            .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.esperando.set(false))).subscribe({
                next: resultado => this.detalle.set(resultado),
                error: () => this.error.set('No se pudo consultar el detalle. Actualiza el estado del previo.')
            });
    }

    private readonly session = inject(SessionService);
    private readonly token = this.session.sesion()?.token;
    private confirmando = false;

    private previo() {
        const t = this.estado()?.trabajo;
        return t?.estado === 'PREVIO' && !this.confirmando ? t : null;
    }

    puedeSalir() {
        return !this.previo() || window.confirm('Si sales, se descartará el histórico sin confirmar y tendrás que validar el archivo de nuevo. ¿Deseas salir?');
    }

    @HostListener('window:beforeunload', ['$event'])
    avisar(evento: BeforeUnloadEvent) {
        if (this.previo()) evento.preventDefault();
    }

    @HostListener('window:pagehide')
    liberar() {
        const t = this.previo();
        if (!t || !this.token) return;
        // La sesión puede haberse cerrado antes de destruir la vista.
        void fetch('api/historico/' + t.id + '/descartar', {
            method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + this.token }
        }).catch(() => { /* La API libera los previos abandonados por inactividad. */ });
    }

    private mantener() {
        const t = this.previo();
        if (!t || !this.session.sesionActiva()) return;
        this.http.post('api/historico/' + t.id + '/mantener', {}).pipe(takeUntilDestroyed(this.destroy))
            .subscribe({ error: e => {
                if (e.status === 404 && this.previo()?.id === t.id) {
                    this.error.set('El previo ya no está disponible. Vuelve a validar el archivo.');
                    this.consultar();
                }
                if (e.status === 403) this.desactivada.emit();
            }});
    }

    constructor() {
        const renovar = window.setInterval(() => this.mantener(), 120000);
        this.destroy.onDestroy(() => {
            window.clearTimeout(this.espera);
            window.clearInterval(renovar);
            this.liberar();
        });
        this.consultar();
    }

    consultar() {
        window.clearTimeout(this.espera);
        this.http.get<Estado>('api/historico').pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: r => {
                if (!r.habilitada) { this.desactivada.emit(); return; }
                if (this.estado()?.trabajo?.id !== r.trabajo?.id) this.acepta.set(false);
                this.estado.set(r);
                this.confirmando = false;
                if (r.trabajo?.estado === 'PREVIO') {
                    const grupos = r.trabajo.grupos ?? [];
                    this.corporaciones = [...new Set(grupos.map(g => g.corporacion ?? 'Por identificar'))].sort();
                    this.anios = [...new Set(grupos.map(g => g.anio ?? 0))].sort();
                    this.corporacion = this.anio = '';
                    this.revisar(r.trabajo, 'Advertencias');
                } else {
                    this.consulta?.unsubscribe();
                    this.detalle.set(null);
                }
                this.accion.set('');
                if (r.trabajo && ['PROCESANDO', 'CONFIRMANDO', 'OCUPADO'].includes(r.trabajo.estado))
                    this.espera = window.setTimeout(() => this.consultar(), 3500);
            },
            error: () => {
                this.error.set('No se pudo consultar el estado. Actualiza antes de volver a enviar el archivo.');
                this.accion.set('');
            }
        });
    }

    actualizar() {
        this.accion.set('Consultando…');
        this.error.set('');
        this.consultar();
    }

    enviar() {
        const archivo = this.archivo();
        const config = this.estado();
        if (!archivo || !config || this.accion()) return;
        if (!archivo.name.toLowerCase().endsWith('.xlsx') || !archivo.size || archivo.size > config.maximoBytes) {
            this.error.set('Revisa el formato y el tamaño del Excel.');
            return;
        }
        const datos = new FormData();
        datos.append('archivo', archivo);
        this.ejecutar('validar', datos, 'Enviando archivo…');
    }

    descartar(t: Trabajo) {
        if ((t.estado === 'PREVIO' || t.estado === 'PROCESANDO') &&
            !window.confirm('¿Descartar este trabajo? Para recuperarlo deberás volver a validar el archivo.')) return;
        this.ejecutar(t.id + '/descartar', {}, 'Cerrando…');
    }

    confirmar(t: Trabajo) {
        if (this.accion() || !this.acepta() || t.estado !== 'PREVIO') return;
        this.confirmando = true;
        this.ejecutar(t.id + '/confirmar', { acepta: true }, 'Guardando el histórico…');
    }

    private ejecutar(ruta: string, cuerpo: object, mensaje: string) {
        if (this.accion()) return;
        window.clearTimeout(this.espera);
        this.accion.set(mensaje);
        this.error.set('');
        this.http.post('api/historico/' + ruta, cuerpo).pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: () => {
                this.archivo.set(null);
                this.acepta.set(false);
                this.consultar();
            },
            error: e => {
                this.error.set(e.error?.mensaje || 'Se perdió la respuesta. Verifica el estado antes de reintentar.');
                this.consultar();
            }
        });
    }

    descargar(t?: Trabajo, tipo = 'previo') {
        if (this.accion()) return;
        this.accion.set('Generando Excel…');
        this.error.set('');
        this.http.get('api/historico/' + (t ? t.id + '/previo?tipo=' + tipo : 'correcciones'), { responseType: 'blob' })
            .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.accion.set(''))).subscribe({
                next: blob => {
                    const url = URL.createObjectURL(blob);
                    const enlace = document.createElement('a');
                    enlace.href = url;
                    enlace.download = !t ? 'Correcciones_historico.xlsx' : tipo === 'advertencias'
                        ? 'Advertencias_historico.xlsx' : tipo === 'incompletas' ? 'Datos_insuficientes.xlsx' : 'PREVIO_Historico_RND.xlsx';
                    enlace.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
                },
                error: () => this.error.set('No se pudo descargar el Excel. Actualiza el estado e intenta nuevamente.')
            });
    }
}
