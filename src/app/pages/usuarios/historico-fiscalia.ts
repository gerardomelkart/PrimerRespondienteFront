import { Component, computed, DestroyRef, HostListener, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ArrastreExcel } from '../carga/arrastre-excel';

interface Detalle {
    archivo?: string; fila: number; entidad: string; folio: string; resultado: string; motivo: string;
}

interface Revision {
    total: number; nuevas: number; pendientes: number; existentes: number; excluidas: number;
    asignaciones: number; transferencias: number; advertencias: number; version: string;
    detalle: Detalle[]; folios: string[];
}

@Component({
    selector: 'app-historico-fiscalia',
    imports: [DecimalPipe, ArrastreExcel],
    templateUrl: './historico-fiscalia.html',
    styleUrls: ['./historico.css', './historico-fiscalia.css']
})
export class HistoricoFiscaliaPage {
    private readonly http = inject(HttpClient);
    private readonly destroy = inject(DestroyRef);
    private readonly ruta = 'api/historico/fiscalias/';
    readonly maximoBytes = input.required<number>();
    readonly archivo = signal<File | null>(null);
    readonly revision = signal<Revision | null>(null);
    readonly accion = signal('');
    readonly error = signal('');
    readonly acepta = signal(false);
    readonly guardado = signal(false);
    readonly federal = signal(false);
    readonly pagina = signal(0);
    readonly tamano = 20;
    readonly filtro = signal('');
    readonly buscar = signal('');
    readonly categorias = computed(() => [...new Set(this.revision()?.detalle.map(d => d.resultado))]);
    readonly filtradas = computed(() => {
        const texto = this.buscar().trim().toLocaleLowerCase('es');
        return (this.revision()?.detalle ?? []).filter(d =>
            (!this.filtro() || d.resultado === this.filtro()) &&
            (!texto || [d.entidad,d.folio,String(d.fila)].some(v => v.toLocaleLowerCase('es').includes(texto))));
    });
    readonly paginas = computed(() => Math.ceil(this.filtradas().length / this.tamano));

    puedeSalir() {
        if (this.accion() === 'confirmar') return false;
        return this.guardado() || !this.archivo() || window.confirm('Si sales, se descartará la carga de Fiscalía sin confirmar. ¿Deseas salir?');
    }

    @HostListener('window:beforeunload', ['$event'])
    antesDeSalir(e: BeforeUnloadEvent) {
        if (this.archivo() && !this.guardado()) e.preventDefault();
    }

    seleccionar(archivo?: File | null) {
        if (!archivo || this.accion()) return;
        this.error.set('');
        this.archivo.set(null);
        if (!/\.(zip|xlsx)$/i.test(archivo.name) || !archivo.size || archivo.size > this.maximoBytes()) {
            this.error.set('Selecciona el ZIP estatal o el Excel de la FGR dentro del tamaño permitido.');
            return;
        }
        this.federal.set(/\.xlsx$/i.test(archivo.name));
        this.archivo.set(archivo);
    }

    reiniciar() {
        if (this.accion()) return;
        this.archivo.set(null);
        this.revision.set(null);
        this.acepta.set(false);
        this.guardado.set(false);
        this.filtro.set('');
        this.buscar.set('');
        this.error.set('');
        this.pagina.set(0);
    }

    enviar(accion: 'validar' | 'confirmar' | 'excel') {
        const archivo = this.archivo();
        const previo = this.revision();
        if (!archivo || this.accion() || this.guardado() || (accion !== 'validar' && !previo)) return;
        if (accion === 'confirmar' && (!this.acepta() || !(previo?.nuevas || previo?.asignaciones))) return;
        const form = new FormData();
        form.append('archivo', archivo);
        if (previo) form.append('version', previo.version);
        if (accion === 'confirmar') form.append('acepta', 'true');
        this.accion.set(accion);
        this.error.set('');
        if (accion === 'excel') {
            this.http.post(this.ruta + accion, form, { responseType: 'blob' })
                .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.accion.set('')))
                .subscribe({
                    next: blob => {
                        const enlace = document.createElement('a');
                        enlace.href = URL.createObjectURL(blob);
                        enlace.download = this.federal() ? 'Revision_historico_FGR.xlsx' : 'Revision_historico_estatal.xlsx';
                        enlace.click();
                        setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
                    },
                    error: e => this.error.set(e.status === 409 ? 'La revisión cambió. Valida el archivo nuevamente.' : 'No se pudo descargar el detalle.')
                });
            return;
        }
        this.http.post<Revision>(this.ruta + accion, form)
            .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.accion.set('')))
            .subscribe({
                next: r => {
                    this.revision.set(r);
                    this.filtro.set('');
                    this.buscar.set('');
                    this.pagina.set(0);
                    if (accion === 'confirmar') {
                        this.guardado.set(true);
                        this.archivo.set(null);
                    }
                },
                error: e => {
                    this.acepta.set(false);
                    if (e.status === 409) this.revision.set(null);
                    this.error.set(e.error?.mensaje || 'No fue posible completar la operación. Revisa el historial antes de volver a intentar.');
                }
            });
    }
}
