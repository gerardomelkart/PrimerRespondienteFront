import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

interface EntregaPendiente {
    id: string;
    folio: string;
    institucion: string;
    inicio: string;
    fin: string;
    pendientes: number;
}

@Component({
    selector: 'app-pendientes-rnd',
    imports: [FormsModule],
    template: `
        <h1>Pendientes RND</h1>
        <section class="tarjeta">
            <h2>Registros no localizados</h2>
            <p>Selecciona una entrega y descarga sus pendientes. Puedes corregir el folio, el nombre o la fecha de detención, o volver a subir el mismo Excel para intentar el cruce otra vez. Conserva todas las filas y sus referencias.</p>
            <p role="status">{{ mensaje() }}</p>
            @if(entregas().length) {
                <label for="entrega-rnd">Entrega</label>
                <select id="entrega-rnd" [(ngModel)]="seleccion" (ngModelChange)="archivo.value=''; guardado=undefined" [disabled]="ocupado()">
                    <option [ngValue]="undefined">Selecciona una entrega</option>
                    @for(e of entregas(); track e.id) {
                        <option [ngValue]="e">{{e.folio}} · {{e.institucion}} · {{e.inicio.slice(0,10)}} al {{e.fin.slice(0,10)}} · {{e.pendientes}} pendientes</option>
                    }
                </select>
                <p><button class="secundario" type="button" [disabled]="!seleccion || ocupado()" (click)="descargar()">
                    <i class="fa-solid fa-file-excel" aria-hidden="true"></i> Descargar pendientes
                </button></p>
                <label for="archivo-rnd">Excel de pendientes</label>
                <input id="archivo-rnd" #archivo type="file" accept=".xlsx" [disabled]="!seleccion || ocupado()" (change)="guardado = archivo.files?.[0]">
                <button class="primario" type="button" [disabled]="!seleccion || !guardado || ocupado()" (click)="cruzar(archivo)">
                    Volver a buscar en RND
                </button>
            }
        </section>
    `
})
export class PendientesRndPage {
    private readonly http = inject(HttpClient);
    private readonly ruta = 'api/primer-respondiente/pendientes-rnd';
    readonly entregas = signal<EntregaPendiente[]>([]);
    readonly ocupado = signal(false);
    readonly mensaje = signal('');
    seleccion?: EntregaPendiente;
    guardado?: File;

    constructor() { this.cargar(); }

    private cargar(resultado = '') {
        this.ocupado.set(true);
        this.http.get<EntregaPendiente[]>(this.ruta).subscribe({
            next: entregas => {
                this.entregas.set(entregas);
                this.seleccion = entregas.find(e => e.id === this.seleccion?.id);
                this.mensaje.set(resultado || (entregas.length ? '' : 'No hay registros pendientes para tu acceso.'));
                this.ocupado.set(false);
            },
            error: () => {
                this.mensaje.set('No fue posible consultar los pendientes.');
                this.ocupado.set(false);
            }
        });
    }

    descargar() {
        const entrega = this.seleccion;
        if(!entrega) return;
        this.ocupado.set(true);
        this.http.get(this.ruta + '/' + entrega.id + '/excel', { responseType: 'blob' }).subscribe({
            next: archivo => {
                const url = URL.createObjectURL(archivo);
                const enlace = document.createElement('a');
                enlace.href = url;
                enlace.download = 'Pendientes_RND_' + entrega.folio + '.xlsx';
                enlace.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                this.ocupado.set(false);
            },
            error: () => {
                this.mensaje.set('No fue posible descargar los pendientes.');
                this.ocupado.set(false);
            }
        });
    }

    cruzar(input: HTMLInputElement) {
        const archivo = input.files?.[0];
        if(!archivo || !this.seleccion) return;
        const datos = new FormData();
        datos.append('archivo', archivo);
        this.ocupado.set(true);
        this.mensaje.set('Buscando pendientes en RND…');
        this.http.post<{ localizados: number; pendientes: number }>(this.ruta + '/' + this.seleccion.id + '/cruzar', datos).subscribe({
            next: resultado => {
                input.value = '';
                this.guardado = undefined;
                this.cargar('Localizados: ' + resultado.localizados + ' · Aún pendientes: ' + resultado.pendientes);
            },
            error: error => {
                this.mensaje.set(error.error?.mensaje || 'No fue posible completar el cruce.');
                this.ocupado.set(false);
            }
        });
    }
}
