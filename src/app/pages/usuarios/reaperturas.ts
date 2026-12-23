import { Component, viewChild, inject, signal, OnDestroy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { HistoricoPage, ConfiguracionHistorica } from './historico';
import { HistoricoFiscaliaPage } from './historico-fiscalia';
import { Subscription } from 'rxjs';
interface Catalogos { anios:number[]; entidades:{id:number;nombre:string}[]; corporaciones:{codigo:string;nombre:string}[]; }
interface Entrega { modulo:string; folio:string; alcance:string; inicio:string; fin:string; reabierta:boolean; }
@Component({
    selector: 'app-reaperturas',
    imports: [DatePipe, FormsModule, HistoricoPage, HistoricoFiscaliaPage],
    templateUrl: './reaperturas.html',
    styleUrl: './reaperturas.css'
})
export class ReaperturasPage implements OnDestroy {
    private http=inject(HttpClient);
    private consulta?:Subscription;
    private opciones?:Subscription;
    catalogos=signal<Catalogos>({anios:[],entidades:[],corporaciones:[]});
    entregas=signal<Entrega[]>([]); mensaje=signal(''); ocupado=signal(false); consultando=signal(false); total=signal(0);
    anio=''; mes=''; quincena=''; entidad=''; corporacion=''; pagina=1; tamano=20; orden='inicio'; descendente=true; elegida?:Entrega;
    readonly meses=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    readonly columnas=[{clave:'modulo',nombre:'Módulo'},{clave:'inicio',nombre:'Periodo'},{clave:'alcance',nombre:'Alcance'},{clave:'folio',nombre:'Folio vigente'},{clave:'reabierta',nombre:'Acción'}];
    readonly historico = signal<ConfiguracionHistorica | null>(null);
    readonly seccion = signal<'permisos' | 'primer' | 'fiscalias'>('permisos');
    private readonly cargaFiscalia = viewChild(HistoricoFiscaliaPage);

    abrir(destino: 'permisos' | 'primer' | 'fiscalias') {
        if (destino === this.seccion() || !this.puedeSalir()) return;
        if (destino === 'permisos') this.volver();
        else this.seccion.set(destino);
    }
    readonly errorHistorico = signal('');
    readonly guardandoHistorico = signal(false);
    private permiso?: Subscription;
    private destinos?: Subscription;
    readonly actualizandoDestinos = signal(false);
    readonly resultadoDestinos = signal('');

    actualizarDestinos() {
        if (this.actualizandoDestinos() || !window.confirm('Se agregarán los seguimientos que correspondan según la autoridad más reciente del RND. Se conservarán los anteriores. ¿Deseas continuar?')) return;
        this.actualizandoDestinos.set(true);
        this.resultadoDestinos.set('');
        this.destinos = this.http.post<{estatales:number; federales:number; enRevision:number}>('api/reaperturas/fiscalia/actualizar-destinos', {}).subscribe({
            next: r => {
                this.actualizandoDestinos.set(false);
                this.resultadoDestinos.set('Nuevos seguimientos estatales · ' + r.estatales + ' · Federales · ' + r.federales +
                    (r.enRevision ? ' · Autoridad sin identificar · ' + r.enRevision : ''));
            },
            error: () => {
                this.actualizandoDestinos.set(false);
                this.resultadoDestinos.set('No fue posible revisar las autoridades en RND. Inténtalo nuevamente.');
            }
        });
    }

    consultarHistorico(){
        this.permiso?.unsubscribe();
        this.permiso = this.http.get<ConfiguracionHistorica>('api/historico').subscribe({
            next: r => this.historico.set(r),
            error: () => this.errorHistorico.set('No se pudo consultar la configuración de la carga histórica.')
        });
    }

    cambiarHistorico(){
        const c = this.historico();
        if (!c || this.guardandoHistorico()) return;
        if (c.habilitada && !window.confirm('Se ocultarán las pestañas y se descartarán los previos sin confirmar. ¿Deseas continuar?')) return;
        this.guardandoHistorico.set(true);
        this.errorHistorico.set('');
        this.permiso = this.http.put<ConfiguracionHistorica>('api/historico/habilitacion', {
            habilitada: !c.habilitada, version: c.version
        }).subscribe({
            next: r => { this.historico.set({...this.historico(), ...r}); this.guardandoHistorico.set(false); },
            error: e => {
                this.errorHistorico.set(e.error?.mensaje || 'No se pudo guardar el permiso.');
                this.guardandoHistorico.set(false);
                this.consultarHistorico();
            }
        });
    }

    private readonly carga = viewChild(HistoricoPage);

    puedeSalir() {
        return this.carga()?.puedeSalir() ?? this.cargaFiscalia()?.puedeSalir() ?? true;
    }

    volver(){
        this.seccion.set('permisos');
        this.consultarHistorico();
        this.cargar();
    }

    constructor(){
        this.consultarHistorico();
        this.opciones=this.http.get<Catalogos>('api/reaperturas/catalogos').subscribe({next:r=>this.catalogos.set(r),error:()=>this.mensaje.set('No fue posible consultar los filtros.')});
        this.bandera = this.http.get<{permitidas:boolean}>('api/reaperturas/fiscalia/actualizaciones').subscribe({
            next: r => this.actualizaciones.set(r.permitidas),
            error: () => this.errorBandera.set('Configuración no disponible')
        });
        this.cargar();
    }
    ngOnDestroy(){this.permiso?.unsubscribe();this.consulta?.unsubscribe();this.opciones?.unsubscribe();this.bandera?.unsubscribe();this.destinos?.unsubscribe();}
    get paginas(){return Math.max(1,Math.ceil(this.total()/this.tamano));}
    limpiar(){this.anio=this.mes=this.quincena=this.entidad=this.corporacion='';this.filtrar();}
    ordenar(campo:string){this.descendente=this.orden===campo && !this.descendente;this.orden=campo;this.filtrar();}
    filtrar(){this.pagina=1;this.mensaje.set('');this.cargar();}
    mover(delta:number){this.pagina+=delta;this.cargar();}
    cargar(){
        this.consulta?.unsubscribe();
        const params:Record<string,string>={pagina:String(this.pagina),tamano:String(this.tamano),orden:this.orden,descendente:String(this.descendente)};
        for(const [k,v] of Object.entries({anio:this.anio,mes:this.mes,quincena:this.quincena,entidad:this.entidad,corporacion:this.corporacion})) if(v)params[k]=v;
        this.consultando.set(true);this.entregas.set([]);
        this.consulta=this.http.get<{total:number;filas:Entrega[]}>('api/reaperturas/consulta',{params}).subscribe({
            next:r=>{this.total.set(r.total);this.entregas.set(r.filas);this.consultando.set(false);},
            error:()=>{this.total.set(0);this.consultando.set(false);this.mensaje.set('No fue posible consultar las entregas.');}
        });
    }
    private bandera?: Subscription;
    readonly actualizaciones = signal<boolean | null>(null);
    readonly errorBandera = signal('');
    readonly guardandoBandera = signal(false);

    cambiarBandera()
    {
        const actual = this.actualizaciones();
        if(actual === null || this.guardandoBandera()) return;
        this.guardandoBandera.set(true);
        this.errorBandera.set('');
        this.bandera = this.http.put<{permitidas:boolean}>('api/reaperturas/fiscalia/actualizaciones', { permitidas: !actual }).subscribe({
            next: r => { this.actualizaciones.set(r.permitidas); this.guardandoBandera.set(false); },
            error: () => { this.guardandoBandera.set(false); this.errorBandera.set('No se pudo guardar el cambio. Intenta de nuevo.'); }
        });
    }

    preparar(entrega: Entrega, dialogo: HTMLDialogElement)
    {
        this.elegida = entrega;
        dialogo.showModal();
    }
    reabrir(){if(!this.elegida || this.ocupado())return;
        this.ocupado.set(true);
        this.http.post('api/reaperturas/'+encodeURIComponent(this.elegida.folio),{}).subscribe({
            next:()=>{this.mensaje.set('Reapertura autorizada para '+this.elegida!.folio+'.');this.ocupado.set(false);this.cargar();},
            error:e=>{this.mensaje.set(e.error?.mensaje ?? 'No fue posible reabrir la entrega.');this.ocupado.set(false);this.cargar();}
        });
    }
}
