import { ArrastreExcel } from '../carga/arrastre-excel';
import { EnlacesRnd } from '../carga/enlaces-rnd';
import { DetalleCruceRnd } from '../../core/models/modelos';
import { Component, computed, DestroyRef, inject, signal, viewChild, ElementRef } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { finalize } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

interface EntregaPendiente {
    id: string;
    folio: string;
    institucion: string;
    inicio: string;
    fin: string;
    pendientes: number;
}

interface ResultadoPendientes extends DetalleCruceRnd {
    observaciones?: { referencia: number; tipo: string; mensaje: string }[];
    token?: string;
    pdf?: string;
    tabla?: string;
    localizados: number;
    pendientes: number;
    referenciasConOtraFecha?: number[];
    referenciasLocalizadasConOtraFecha?: number[];
}

@Component({
    selector: 'app-pendientes-rnd',
    imports: [ArrastreExcel, FormsModule, DecimalPipe, EnlacesRnd],
    styleUrl: '../carga/carga.css',
    styles: [`
        .acuse-contenido .loading-carga-contenido { background: #fff; border-radius: 12px; margin: auto; }
        .entrega select { width:100%; }
        .paso-archivo { margin-top:24px; }
        .arrastre { margin:16px 0; }
        .arrastre input[hidden] { display:none; }
        .detalle-cruce { max-height:350px; overflow:auto; margin-top:16px; }
        .resultado-cabecera { flex-wrap:wrap; }
        .accion-cruce { display:flex; justify-content:flex-end; }
    `],
    template: `
        @if(mensaje()) { <p class="aviso" role="status">{{ mensaje() }}</p> }
        <div class="titulo">
            <div>
                <span class="etiqueta">RECEPCIÓN DE INFORMACIÓN</span>
                <h1>Pendientes RND</h1>
                <p class="muted">Selecciona la entrega y carga el Excel de pendientes para volver a buscar los registros.</p>
            </div>
        </div>
        <div class="progreso" aria-label="Pasos de actualización">
            <span [class.actual]="!resultado()" [attr.aria-current]="!resultado() ? 'step' : null">1. Seleccionar archivo</span>
            <span [class.actual]="resultado() && !confirmada()" [attr.aria-current]="resultado() && !confirmada() ? 'step' : null">2. Revisar resultados</span>
            <span [class.actual]="confirmada()" [attr.aria-current]="confirmada() ? 'step' : null">3. Folio y acuse</span>
        </div>
        @if(confirmada() && resultado(); as cruce) {
            <section class="tarjeta entrega-finalizada" aria-label="Actualización confirmada">
                <div role="status">
                    <strong><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Actualización confirmada · {{ entregaProcesada?.folio }}</strong>
                    <p>{{ cruce.localizados | number }} {{ cruce.localizados === 1 ? 'registro localizado' : 'registros localizados' }} en esta actualización · {{ cruce.pendientes | number }} pendientes.</p>
                </div>
                <button type="button" class="secundario" (click)="abrirAcuse()">Ver acuse</button>
            </section>
            @if(entregas().length) {
                <div class="acciones">
                    <button type="button" class="secundario" [disabled]="ocupado()" (click)="volverAlArchivo()">Nueva actualización</button>
                </div>
            }
        } @else if(resultado(); as cruce) {
            <section class="tarjeta resultado" aria-labelledby="titulo-resultado">
                <div class="acciones">
                    <button type="button" class="secundario" [disabled]="ocupado()" (click)="volverAlArchivo()">
                        <i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Regresar y corregir
                    </button>
                </div>
                <div class="resultado-cabecera">
                    <div>
                        <h2 id="titulo-resultado">Resultado de la búsqueda</h2>
                        <p>{{ cruce.localizados | number }} localizados · {{ cruce.pendientes | number }} pendientes · {{ observaciones().length | number }} advertencias</p>
                        @if(cruce.tabla) { <p class="muted">Corte del RND del {{ cruce.tabla }}</p> }
                    </div>
                    <button type="button" class="secundario" (click)="abrirAcuse()">
                        <i class="fa-solid fa-file-pdf" aria-hidden="true"></i> Ver acuse previo
                    </button>
                </div>
                <app-enlaces-rnd [resultado]="cruce" columna="Referencia del Excel" />
                @if(observaciones().length) {
                    <div class="tabla-scroll detalle-cruce" #detalleAdvertencias tabindex="-1" aria-label="Advertencias del cruce">
                            <table class="tabla-validacion">
                                <thead><tr><th scope="col">Tipo</th><th scope="col">Referencia del Excel</th><th scope="col">Mensaje</th></tr></thead>
                                <tbody>
                                    @for(aviso of observaciones(); track $index) {
                                        <tr><td><span class="tipo-incidencia">{{ aviso.tipo }}</span></td><td>{{ aviso.referencia }}</td><td>{{ aviso.mensaje }}</td></tr>
                                    }
                                </tbody>
                            </table>
                    </div>
                }
            </section>
        } @else if(entregas().length) {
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
                    <p class="muted">Puedes corregir el folio, el nombre, la fecha y la entidad de detención según tu acceso. Conserva todas las filas y sus referencias.</p>
                    @if(!descargaDisponible) {
                        <div class="arrastre" [arrastreExcel]="!ocupado()" (archivoSoltado)="mensaje.set('Descarga primero el Excel de esta entrega.')" (avisoArrastre)="mensaje.set($event)">
                            <i class="fa-solid fa-file-excel" aria-hidden="true"></i>
                            <strong>Descarga el Excel de esta entrega para continuar</strong>
                            <button class="primario" type="button" [disabled]="ocupado()" (click)="descargar()">
                                {{ ocupado() ? 'Descargando…' : 'Descargar Excel' }}
                            </button>
                        </div>
                    } @else {
                        <div class="arrastre" [class.con-archivo]="guardado" [arrastreExcel]="!ocupado()"
        (archivoSoltado)="seleccionar($event)" (avisoArrastre)="mensaje.set($event)">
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
        <dialog #modalAdvertencias class="modal-advertencias" aria-labelledby="titulo-advertencias-pendientes"
            aria-describedby="detalle-advertencias-pendientes" (cancel)="$event.preventDefault(); revisarAdvertencias()">
            <div class="resumen-advertencias">
                <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                <div>
                    <h2 id="titulo-advertencias-pendientes">{{ observaciones().length | number }} {{ observaciones().length === 1 ? 'advertencia' : 'advertencias' }} en la búsqueda</h2>
                    <p id="detalle-advertencias-pendientes">Revisa las referencias señaladas o abre el acuse previo. La actualización se guarda al confirmar.</p>
                    <div class="acciones-advertencias">
                        <button type="button" class="primario" (click)="revisarAdvertencias()" autofocus>Revisar advertencias</button>
                        <button type="button" class="secundario" (click)="abrirAcuse()">Continuar al acuse previo</button>
                    </div>
                </div>
            </div>
        </dialog>
        <dialog #modalAcuse class="modal-acuse" aria-labelledby="titulo-acuse-pendientes" (close)="liberarAcuse()" (cancel)="ocupado() && $event.preventDefault()">
            <div class="acuse-cabecera">
                <div><span>PRIMER RESPONDIENTE</span><h2 id="titulo-acuse-pendientes">{{ resultado()?.token ? 'Vista previa del acuse' : 'Acuse actualizado del periodo' }}</h2></div>
                <button type="button" class="cerrar-acuse" aria-label="Cerrar acuse" [disabled]="ocupado()" (click)="modalAcuse.close()">×</button>
            </div>
            <div class="acuse-resumen"><strong>{{ resultado()?.token ? 'Al confirmar se guardarán las correcciones del Excel, incluso en las filas que sigan pendientes.' : entregaProcesada?.folio }}</strong><span>{{ entregaProcesada?.inicio?.slice(0,10) }} al {{ entregaProcesada?.fin?.slice(0,10) }}</span></div>
            <div class="acuse-contenido">
                @if(resultado()?.token && ocupado()) {
                    <div class="loading-carga-contenido" role="status">
                        <span class="loading-carga-spinner" aria-hidden="true"></span>
                        <h3>Guardando actualización</h3>
                        <p>Espera a que se genere el acuse definitivo.</p>
                    </div>
                } @else {
                    @if(cargandoAcuse()) { <p role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Generando acuse…</p> }
                    @if(errorAcuse()) { <div class="aviso" role="alert">No fue posible abrir el acuse. <button type="button" class="secundario" (click)="abrirAcuse()">Reintentar</button></div> }
                    @if(acuse(); as pdf) { <iframe [src]="pdf" title="Acuse del periodo"></iframe> }
                }
            </div>
            <div class="acuse-acciones">
                <button type="button" class="secundario" [disabled]="ocupado()" (click)="modalAcuse.close()">{{ resultado()?.token ? 'Volver a los resultados' : 'Cerrar' }}</button>
                <button type="button" class="primario" [disabled]="!acuse() || ocupado()" (click)="descargarAcuse()"><i class="fa-solid fa-download" aria-hidden="true"></i> {{ resultado()?.token ? 'Descargar vista previa' : 'Descargar acuse PDF' }}</button>
                @if(resultado()?.token) {
                    @if(errorConfirmacion()) { <p class="aviso" role="alert">{{ errorConfirmacion() }}</p> }
                    <button type="button" class="primario" [disabled]="!acuse() || ocupado()" (click)="confirmar()">
                        {{ ocupado() ? 'Confirmando…' : 'Confirmar actualización' }}
                    </button>
                }
            </div>
        </dialog>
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
    private readonly sanitizer = inject(DomSanitizer);
    private readonly destruccion = inject(DestroyRef);
    private readonly modalAdvertencias = viewChild.required<ElementRef<HTMLDialogElement>>('modalAdvertencias');
    private readonly modalAcuse = viewChild.required<ElementRef<HTMLDialogElement>>('modalAcuse');
    private readonly detalleAdvertencias = viewChild<ElementRef<HTMLDivElement>>('detalleAdvertencias');
    readonly resultado = signal<ResultadoPendientes | null>(null);
    readonly observaciones = computed(() => {
        const r = this.resultado();
        if(r?.observaciones) return r.observaciones;
        const localizadas = new Set(r?.referenciasLocalizadasConOtraFecha);
        return (r?.referenciasConOtraFecha ?? []).map(referencia => ({
            referencia, tipo: 'Advertencia', mensaje: localizadas.has(referencia)
                ? 'Localizado por nombre con otra fecha.' : 'Coincidencia en faltas administrativas con otra fecha. El registro sigue pendiente.'
        }));
    });
    readonly acuse = signal<SafeResourceUrl | null>(null);
    readonly confirmada = signal(false);
    readonly cargandoAcuse = signal(false);
    readonly errorAcuse = signal(false);
    readonly errorConfirmacion = signal('');
    private urlAcuse?: string;
    entregaProcesada?: EntregaPendiente;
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
        this.mensaje.set('');
        this.resultado.set(null);
    }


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


    constructor() {
        this.destruccion.onDestroy(() => this.liberarAcuse());
        this.cargar();
    }

    volverAlArchivo() {
        this.resultado.set(null);
        this.confirmada.set(false);
        this.mensaje.set(this.entregas().length ? '' : 'No hay registros pendientes para tu acceso.');
    }

    revisarAdvertencias() {
        this.modalAdvertencias().nativeElement.close();
        const detalle = this.detalleAdvertencias()?.nativeElement;
        detalle?.focus();
    }

    abrirAcuse() {
        const entrega = this.entregaProcesada;
        if(!entrega || this.cargandoAcuse()) return;
        this.modalAdvertencias().nativeElement.close();
        const dialogo = this.modalAcuse().nativeElement;
        if(!dialogo.open) dialogo.showModal();
        this.liberarAcuse();
        this.errorAcuse.set(false);
        const pdfPrevio = this.resultado()?.pdf;
        if(pdfPrevio) {
            const bytes = Uint8Array.from(atob(pdfPrevio), caracter => caracter.charCodeAt(0));
            this.urlAcuse = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
            this.acuse.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.urlAcuse));
            return;
        }
        this.cargandoAcuse.set(true);
        this.http.get('api/historial/cargas/' + entrega.id + '/acuse', { responseType: 'blob' })
            .pipe(takeUntilDestroyed(this.destruccion), finalize(() => this.cargandoAcuse.set(false)))
            .subscribe({
                next: pdf => {
                    if(!dialogo.open) return;
                    this.urlAcuse = URL.createObjectURL(pdf);
                    this.acuse.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.urlAcuse));
                },
                error: () => this.errorAcuse.set(true)
            });
    }

    liberarAcuse() {
        if(this.urlAcuse) URL.revokeObjectURL(this.urlAcuse);
        this.urlAcuse = undefined;
        this.acuse.set(null);
    }

    descargarAcuse() {
        if(!this.urlAcuse || !this.entregaProcesada) return;
        const enlace = document.createElement('a');
        enlace.href = this.urlAcuse;
        enlace.download = (this.resultado()?.token ? 'Acuse_previo_' : 'Acuse_') + this.entregaProcesada.folio + '.pdf';
        enlace.click();
    }

    private cargar() {
        this.ocupado.set(true);
        this.http.get<EntregaPendiente[]>(this.ruta).subscribe({
            next: entregas => {
                this.entregas.set(entregas);
                this.seleccion = entregas.find(e => e.id === this.seleccion?.id);
                this.mensaje.set(entregas.length || this.resultado() ? '' : 'No hay registros pendientes para tu acceso.');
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

    confirmar() {
        const entrega = this.entregaProcesada;
        const token = this.resultado()?.token;
        if(!entrega || !token || !this.guardado || this.ocupado()) return;
        const datos = new FormData();
        datos.append('archivo', this.guardado);
        datos.append('token', token);
        this.errorConfirmacion.set('');
        this.ocupado.set(true);
        this.http.post<ResultadoPendientes>(this.ruta + '/' + entrega.id + '/cruzar', datos)
            .pipe(takeUntilDestroyed(this.destruccion))
            .subscribe({
                next: resultado => {
                    this.resultado.update(previo => ({ ...resultado, tabla: previo?.tabla }));
                    this.confirmada.set(true);
                    this.guardado = undefined;
                    this.entregaDescargada = undefined;
                    this.cargar();
                    this.abrirAcuse();
                },
                error: error => {
                    this.errorConfirmacion.set(error.error?.mensaje || 'No fue posible confirmar la actualización.');
                    this.ocupado.set(false);
                }
            });
    }

    cruzar(modal: HTMLDialogElement) {
        const archivo = this.guardado;
        const entrega = this.seleccion;
        if(!archivo || !entrega || !this.descargaDisponible || this.ocupado()) return;
        const datos = new FormData();
        datos.append('archivo', archivo);
        this.errorConfirmacion.set('');
        this.mensaje.set('');
        this.resultado.set(null);
        modal.showModal();
        this.ocupado.set(true);
        this.http.post<ResultadoPendientes>(this.ruta + '/' + entrega.id + '/vista-previa', datos)
            .pipe(takeUntilDestroyed(this.destruccion), finalize(() => modal.close())).subscribe({
                next: resultado => {
                    this.resultado.set(resultado);
                    this.entregaProcesada = entrega;
                    this.ocupado.set(false);
                    modal.close();
                    if(this.observaciones().length) this.modalAdvertencias().nativeElement.showModal();
                    else this.abrirAcuse();
                },
                error: error => {
                    this.mensaje.set(error.error?.mensaje || 'No fue posible obtener la vista previa.');
                    this.ocupado.set(false);
                }
            });
    }
}
