import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

export interface ConfiguracionHistorica {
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

    constructor() {
        this.destroy.onDestroy(() => window.clearTimeout(this.espera));
        this.consultar();
    }

    consultar() {
        window.clearTimeout(this.espera);
        this.http.get<Estado>('api/historico').pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: r => {
                if (!r.habilitada) { this.desactivada.emit(); return; }
                if (this.estado()?.trabajo?.id !== r.trabajo?.id) this.acepta.set(false);
                this.estado.set(r);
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
        if (!this.acepta() || t.estado !== 'PREVIO') return;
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

    descargar(t?: Trabajo) {
        if (this.accion()) return;
        this.accion.set('Generando Excel…');
        this.error.set('');
        this.http.get('api/historico/' + (t ? t.id + '/previo' : 'correcciones'), { responseType: 'blob' })
            .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.accion.set(''))).subscribe({
                next: blob => {
                    const url = URL.createObjectURL(blob);
                    const enlace = document.createElement('a');
                    enlace.href = url;
                    enlace.download = t ? 'PREVIO_Historico_RND.xlsx' : 'Correcciones_historico.xlsx';
                    enlace.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
                },
                error: () => this.error.set('No se pudo descargar el Excel. Actualiza el estado e intenta nuevamente.')
            });
    }
}
