import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, afterRenderEffect, effect, inject, input, output, signal, viewChild } from '@angular/core';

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
    readonly irACarga = output<Periodo>();
    private readonly http = inject(HttpClient);
    private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('aviso');

    constructor() {
        effect(onCleanup => {
            this.acceso();
            const solicitud = this.http.get<{ avisos?: Periodo[] }>('api/fiscalias/catalogos').subscribe({
                next: catalogos => this.periodos.set(catalogos.avisos ?? []),
                error: () => this.periodos.set([])
            });
            onCleanup(() => {
                solicitud.unsubscribe();
                this.periodos.set([]);
            });
        });
        afterRenderEffect(() => {
            const dialogo = this.dialogo().nativeElement;
            if(this.periodos().length && !dialogo.open) dialogo.showModal();
            if(!this.periodos().length && dialogo.open) dialogo.close();
        });
    }

    abrirCarga(periodo: Periodo) {
        this.dialogo().nativeElement.close();
        this.irACarga.emit(periodo);
    }
}
