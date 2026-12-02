import { Component, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { finalize } from 'rxjs';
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
    imports: [FormsModule, DecimalPipe],
    styleUrl: '../carga/carga.css',
    styles: [`
        .entrega select { width:100%; }
        .paso-archivo { margin-top:24px; }
        .arrastre { margin:16px 0; }
        .arrastre input[hidden] { display:none; }
        .referencias { overflow-wrap:anywhere; }
        .accion-cruce { display:flex; justify-content:flex-end; }
    `],
    template: `
        <h1>Pendientes RND</h1>
        <p class="muted">Corrige los registros no localizados o vuelve a intentar el cruce con los mismos datos.</p>
        @if(mensaje()) { <p class="aviso" role="status">{{ mensaje() }}</p> }
        @if(referenciasConOtraFecha().length) {
            <div class="aviso" role="status">
                <strong>Advertencia: {{ referenciasConOtraFecha().length }} coincidencias de nombre con otra fecha</strong>
                <div>Estas filas siguen pendientes. Revisa la fecha de detención en el Excel.</div>
                <details>
                    <summary>Ver referencias del Excel</summary>
                    <p class="referencias">{{ referenciasConOtraFecha().join(', ') }}</p>
                </details>
            </div>
        }
        @if(entregas().length) {
            <section class="tarjeta">
                <h2>1. Selecciona una entrega</h2>
                <div class="entrega">
                    <div>
                        <label for="entrega-rnd">Entrega</label>
                        <select id="entrega-rnd" [ngModel]="seleccion" (ngModelChange)="cambiarEntrega($event)" [disabled]="ocupado()">
                            <option [ngValue]="undefined">Selecciona una entrega</option>
                            @for(e of entregas(); track e.id) {
                                <option [ngValue]="e">{{e.folio}} · {{e.institucion}} · {{e.inicio.slice(0,10)}} al {{e.fin.slice(0,10)}} · {{e.pendientes}} pendientes</option>
                            }
                        </select>
                    </div>
                </div>
            </section>
            @if(seleccion) {
                <section class="tarjeta paso-archivo">
                    <h2>2. Vuelve a buscar en RND</h2>
                    <p class="muted">Si hace falta, corrige el folio, nombre o fecha de detención. Conserva todas las filas y sus referencias.</p>
                    @if(!descargaDisponible) {
                        <div class="arrastre">
                            <i class="fa-solid fa-file-excel" aria-hidden="true"></i>
                            <strong>Descarga el Excel de esta entrega para continuar</strong>
                            <button class="primario" type="button" [disabled]="ocupado()" (click)="descargar()">
                                {{ ocupado() ? 'Descargando…' : 'Descargar Excel' }}
                            </button>
                        </div>
                    } @else {
                        <div class="arrastre" [class.con-archivo]="guardado" [class.arrastrando]="arrastrando"
                            (dragover)="$event.preventDefault(); arrastrando=!ocupado()" (dragleave)="arrastrando=false" (drop)="soltar($event)">
                            @if(guardado; as seleccionado) {
                                <div class="archivo-seleccionado" role="status">
                                    <i class="fa-solid fa-file-excel archivo-icono" aria-hidden="true"></i>
                                    <div>
                                        <span class="archivo-estado"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Excel listo para buscar</span>
                                        <strong>{{ seleccionado.name }}</strong>
                                        <small>{{ seleccionado.size / 1024 | number:'1.0-1' }} KB</small>
                                    </div>
                                    <button class="quitar-archivo" type="button" aria-label="Quitar archivo seleccionado"
                                        (click)="quitarArchivo()" [disabled]="ocupado()">
                                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                                    </button>
                                </div>
                            } @else {
                                <i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i>
                                <strong>Arrastra aquí el Excel de pendientes</strong>
                                <span>Formato .xlsx</span>
                            }
                            <input #archivo hidden type="file" accept=".xlsx" aria-label="Excel de pendientes"
                                (change)="seleccionar(archivo.files?.[0]); archivo.value=''" [disabled]="ocupado()">
                            <button class="secundario" type="button" (click)="archivo.click()" [disabled]="ocupado()">
                                {{ guardado ? 'Cambiar archivo' : 'Seleccionar archivo' }}
                            </button>
                        </div>
                        <div class="accion-cruce">
                            <button class="primario" type="button" [disabled]="!guardado || ocupado()" (click)="cruzar(modalCruce)">
                                <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Volver a buscar en RND
                            </button>
                        </div>
                    }
                </section>
            }
        } @else if(ocupado()) {
            <p role="status">Consultando entregas…</p>
        }
        <dialog #modalCruce class="loading-carga" aria-labelledby="titulo-cruce-rnd"
            aria-describedby="detalle-cruce-rnd" (cancel)="$event.preventDefault()">
            <div class="loading-carga-contenido" tabindex="-1" autofocus>
                <span class="loading-carga-spinner" aria-hidden="true"></span>
                <h2 id="titulo-cruce-rnd">Buscando pendientes en RND</h2>
                <p id="detalle-cruce-rnd">Estamos consultando los registros de tu Excel. Espera a que aparezca el resultado.</p>
            </div>
        </dialog>
    `
})
export class PendientesRndPage {
    private readonly http = inject(HttpClient);
    private readonly ruta = 'api/primer-respondiente/pendientes-rnd';
    readonly entregas = signal<EntregaPendiente[]>([]);
    readonly ocupado = signal(false);
    readonly mensaje = signal('');
    readonly referenciasConOtraFecha = signal<number[]>([]);
    seleccion?: EntregaPendiente;
    guardado?: File;
    private entregaDescargada?: string;

    get descargaDisponible() {
        return this.seleccion !== undefined && this.seleccion.id === this.entregaDescargada;
    }

    cambiarEntrega(entrega?: EntregaPendiente) {
        this.seleccion = entrega;
        this.entregaDescargada = undefined;
        this.guardado = undefined;
        this.arrastrando = false;
        this.mensaje.set('');
        this.referenciasConOtraFecha.set([]);
    }

    arrastrando = false;

    seleccionar(archivo?: File) {
        if(this.ocupado() || !this.descargaDisponible || !archivo) return;
        if(!archivo.name.toLowerCase().endsWith('.xlsx')) {
            this.mensaje.set('Selecciona un archivo en formato .xlsx.');
            return;
        }
        this.guardado = archivo;
        this.mensaje.set('');
    }

    quitarArchivo() {
        if(this.ocupado()) return;
        this.guardado = undefined;
        this.mensaje.set('');
    }

    soltar(evento: DragEvent) {
        evento.preventDefault();
        this.arrastrando = false;
        this.seleccionar(evento.dataTransfer?.files[0]);
    }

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
        if(!entrega || this.ocupado()) return;
        this.mensaje.set('');
        this.ocupado.set(true);
        this.http.get(this.ruta + '/' + entrega.id + '/excel', { responseType: 'blob' }).subscribe({
            next: archivo => {
                const url = URL.createObjectURL(archivo);
                const enlace = document.createElement('a');
                enlace.href = url;
                enlace.download = 'Pendientes_RND_' + entrega.folio + '.xlsx';
                enlace.click();
                this.entregaDescargada = entrega.id;
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                this.ocupado.set(false);
            },
            error: () => {
                this.mensaje.set('No fue posible descargar los pendientes.');
                this.ocupado.set(false);
            }
        });
    }

    cruzar(modal: HTMLDialogElement) {
        const archivo = this.guardado;
        if(!archivo || !this.seleccion || !this.descargaDisponible || this.ocupado()) return;
        const datos = new FormData();
        datos.append('archivo', archivo);
        this.mensaje.set('');
        this.referenciasConOtraFecha.set([]);
        modal.showModal();
        this.ocupado.set(true);
        this.http.post<{ localizados: number; pendientes: number; referenciasConOtraFecha?: number[] }>(this.ruta + '/' + this.seleccion.id + '/cruzar', datos)
            .pipe(finalize(() => modal.close())).subscribe({
                next: resultado => {
                    this.referenciasConOtraFecha.set(resultado.referenciasConOtraFecha ?? []);
                    this.guardado = undefined;
                    this.entregaDescargada = undefined;
                    this.cargar('Localizados: ' + resultado.localizados + ' · Aún pendientes: ' + resultado.pendientes);
                },
                error: error => {
                    this.mensaje.set(error.error?.mensaje || 'No fue posible completar el cruce.');
                    this.ocupado.set(false);
                }
            });
    }
}
