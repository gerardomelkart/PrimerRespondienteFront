import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, afterRenderEffect, effect, inject, input, signal, viewChild } from '@angular/core';
import { Subscription, finalize } from 'rxjs';

interface Periodo { inicio: string; fin: string; }

@Component({
    selector: 'app-aviso-recarga',
    imports: [DatePipe],
    templateUrl: './aviso-recarga.html',
    styleUrl: './aviso-recarga.css'
})
export class AvisoRecarga {
    readonly acceso = input.required<number | undefined>();
    readonly periodos = signal<Periodo[]>([]);
    readonly descargando = signal('');
    readonly error = signal('');
    private readonly http = inject(HttpClient);
    private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('aviso');
    private descarga?: Subscription;

    constructor() {
        effect(onCleanup => {
            this.acceso();
            const solicitud = this.http.get<{ avisos?: Periodo[] }>('api/fiscalias/catalogos').subscribe({
                next: catalogos => this.periodos.set(catalogos.avisos ?? []),
                error: () => this.periodos.set([])
            });
            onCleanup(() => {
                solicitud.unsubscribe();
                this.descarga?.unsubscribe();
                this.periodos.set([]);
                this.error.set('');
            });
        });
        afterRenderEffect(() => {
            const dialogo = this.dialogo().nativeElement;
            if(this.periodos().length && !dialogo.open) dialogo.showModal();
            if(!this.periodos().length && dialogo.open) dialogo.close();
        });
    }

    descargar(periodo: Periodo) {
        if(this.descargando()) return;
        this.descargando.set(periodo.inicio);
        this.error.set('');
        const inicio = periodo.inicio.slice(0, 10);
        const fin = periodo.fin.slice(0, 10);
        this.descarga = this.http.get('api/fiscalias/plantilla', { params: { inicio, fin }, responseType: 'blob' })
            .pipe(finalize(() => this.descargando.set('')))
            .subscribe({
                next: archivo => {
                    const url = URL.createObjectURL(archivo);
                    const enlace = document.createElement('a');
                    enlace.href = url;
                    enlace.download = `Plantilla_Fiscalia_${inicio}_al_${fin}.xlsx`;
                    enlace.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                },
                error: () => this.error.set('No fue posible descargar la plantilla. Intenta de nuevo.')
            });
    }
}
