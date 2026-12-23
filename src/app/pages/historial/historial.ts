import { Component, computed, ElementRef, inject, input, OnInit, OnDestroy, signal, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { SessionService } from '../../core/services/session.service';

interface Entrega {
    id: string;
    alcance: string;
    acuseModulo: string;
    usuario: string;
    folio: string;
    inicio: string;
    fin: string;
    fecha: string;
    registros: number;
}

@Component({
    selector: 'app-historial',
    imports: [FormsModule, DatePipe],
    styleUrl: '../informes/informes.css',
    templateUrl: './historial.html',
    styles: [`
        dialog { width: min(900px, 92vw); border: 0; border-radius: 12px; padding: 24px; }
        dialog::backdrop { background: #14202db3; }
        iframe { display: block; width: 100%; height: 65vh; border: 0; margin: 12px 0; }
        .descargar-acuse {display:inline-flex; align-items:center; gap:8px; text-decoration:none;}
        .acciones { display: flex; justify-content: flex-end; gap: 12px; align-items: center; }
    `]
})
export class HistorialPage implements OnInit, OnDestroy {
    private http = inject(HttpClient);
    private sanitizer = inject(DomSanitizer);
    private readonly rol = inject(SessionService).sesion()?.usuario.rol;
    readonly administrador = this.rol === 'SUPER_USUARIO';
    readonly fiscalia = input.required<boolean>();
    readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
    readonly filas = signal<Entrega[]>([]);
    readonly usuarios = computed(() => [...new Set(this.filas().map(f => f.usuario))].sort());
    readonly usuario = signal('');
    readonly texto = signal('');
    readonly columna = signal<keyof Entrega>('fecha');
    readonly sentido = signal(-1);
    readonly pagina = signal(0);
    readonly tamano = signal(20);
    readonly filtradas = computed(() => {
        const texto = this.texto().trim().toLocaleLowerCase('es');
        const clave = this.columna();
        return this.filas().filter(f => (!this.usuario() || f.usuario === this.usuario()) &&
            (f.folio.toLocaleLowerCase('es').includes(texto) || f.usuario.toLocaleLowerCase('es').includes(texto) ||
                (f.alcance ?? '').toLocaleLowerCase('es').includes(texto)))
            .sort((a,b) => String(a[clave]).localeCompare(String(b[clave]), 'es', {numeric:true}) * this.sentido());
    });
    readonly paginas = computed(() => Math.max(1, Math.ceil(this.filtradas().length / this.tamano())));
    readonly visibles = computed(() => this.filtradas().slice(this.pagina()*this.tamano(), (this.pagina()+1)*this.tamano()));
    readonly columnas = computed(() => {
        const columnas: [keyof Entrega, string][] = [['fecha','Fecha de entrega'],['usuario','Usuario'],
            ['alcance',this.fiscalia() ? 'Fiscalía y entidades' : 'Entidad o institución']];
        if (!this.fiscalia()) columnas.push(['inicio','Periodo']);
        columnas.push(['folio','Folio'],['registros','Registros']);
        return columnas;
    });
    readonly estado = signal('Consultando cargas…');
    readonly pdf = signal<SafeResourceUrl|null>(null);
    readonly mensajePdf = signal('');
    folio = '';
    url = '';
    private solicitudPdf?: Subscription;
    private lista?: Subscription;

    ngOnInit() {
        this.lista = this.http.get<Entrega[]>('api/historial/cargas', { params: { fiscalia: this.fiscalia() } }).subscribe({
            next: filas => { this.filas.set(filas); this.estado.set(''); },
            error: () => this.estado.set('No fue posible consultar las cargas.')
        });
    }

    ordenar(clave: keyof Entrega) {
        this.sentido.set(clave === this.columna() ? -this.sentido() : 1);
        this.columna.set(clave);
        this.pagina.set(0);
    }

    abrir(fila: Entrega) {
        this.liberar();
        this.folio = fila.folio;
        this.mensajePdf.set('Abriendo acuse…');
        this.modal().nativeElement.showModal();
        this.solicitudPdf = this.http.get('api/historial/cargas/' + fila.id + '/acuse', {
            params: { fiscalia: fila.acuseModulo === 'Fiscalía' }, responseType: 'blob'
        }).subscribe({
            next: blob => {
                this.url = URL.createObjectURL(blob);
                this.pdf.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.url));
                this.mensajePdf.set('');
            },
            error: () => this.mensajePdf.set('No fue posible abrir el acuse. Verifica que la entrega siga vigente.')
        });
    }

    liberar() {
        this.solicitudPdf?.unsubscribe();
        if(this.url) URL.revokeObjectURL(this.url);
        this.url = '';
        this.pdf.set(null);
    }

    ngOnDestroy() { this.lista?.unsubscribe(); this.liberar(); }
}
