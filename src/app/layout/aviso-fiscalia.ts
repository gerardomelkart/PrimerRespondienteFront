import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';

interface AvisosFiscalia { total: number; ultimo: string; }

@Component({
    selector: 'app-aviso-fiscalia',
    templateUrl: './aviso-fiscalia.html',
    styleUrl: './aviso-fiscalia.css'
})
export class AvisoFiscalia
{
    readonly acceso = input.required<string>();
    readonly irACarga = output<void>();
    readonly aviso = signal<AvisosFiscalia | null>(null);
    private readonly http = inject(HttpClient);
    private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('avisoFiscalia');

    constructor()
    {
        effect(onCleanup => {
            const clave = this.clave();
            let desde = '0';
            try
            {
                desde = sessionStorage.getItem(clave) ?? '0';
            }
            catch
            {
                // La consulta sigue disponible si el navegador bloquea el almacenamiento.
            }
            this.aviso.set(null);
            const solicitud = this.http.get<AvisosFiscalia>('api/fiscalias/avisos', { params: { desde } }).subscribe({
                next: aviso => { if(aviso.total > 0) this.aviso.set(aviso); },
                error: () => this.aviso.set(null)
            });
            onCleanup(() => solicitud.unsubscribe());
        });
        afterRenderEffect(() => {
            const dialogo = this.dialogo().nativeElement;
            if(this.aviso() && !dialogo.open) dialogo.showModal();
            if(!this.aviso() && dialogo.open) dialogo.close();
        });
    }

    private clave() { return 'eficiencia-ministerial.aviso-recarga.' + this.acceso(); }

    cerrar()
    {
        const aviso = this.aviso();
        if(!aviso) return;
        try
        {
            sessionStorage.setItem(this.clave(), aviso.ultimo);
        }
        catch
        {
            // El aviso se cierra durante esta sesión de la vista.
        }
        this.aviso.set(null);
    }

    abrirCarga()
    {
        this.cerrar();
        this.irACarga.emit();
    }
}
