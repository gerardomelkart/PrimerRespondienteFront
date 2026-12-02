import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, afterRenderEffect, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';

import { AvisoFiscalia, AvisosFiscaliaService } from '../core/services/avisos-fiscalia.service';

@Component({
    selector: 'app-aviso-recarga',
    imports: [DatePipe],
    templateUrl: './aviso-recarga.html',
    styleUrl: './aviso-recarga.css'
})
export class AvisoRecarga {
    readonly acceso = input.required<number | undefined>();
    private readonly avisos = inject(AvisosFiscaliaService);
    private readonly recibidos = signal<AvisoFiscalia[]>([]);
    private readonly cerrado = signal(false);
    readonly periodos = computed(() => this.recibidos().filter(aviso => !this.avisos.oculto(aviso)));
    readonly irACarga = output<AvisoFiscalia>();
    private readonly http = inject(HttpClient);
    private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('aviso');

    constructor() {
        effect(onCleanup => {
            this.acceso();
            this.cerrado.set(false);
            const solicitud = this.http.get<{ avisos?: AvisoFiscalia[] }>('api/fiscalias/catalogos').subscribe({
                next: catalogos => this.recibidos.set(catalogos.avisos ?? []),
                error: () => this.recibidos.set([])
            });
            onCleanup(() => {
                solicitud.unsubscribe();
                this.recibidos.set([]);
            });
        });
        afterRenderEffect(() => {
            const dialogo = this.dialogo().nativeElement;
            const mostrar = !this.cerrado() && this.periodos().length > 0;
            if(mostrar && !dialogo.open) dialogo.showModal();
            if(!mostrar && dialogo.open) dialogo.close();
        });
    }

    cerrar() { this.cerrado.set(true); }

    abrirCarga(periodo: AvisoFiscalia) {
        this.cerrar();
        this.irACarga.emit(periodo);
    }
}
