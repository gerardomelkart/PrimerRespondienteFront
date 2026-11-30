import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccesoUsuario, Usuario } from '../core/models/modelos';
import { SessionService } from '../core/services/session.service';
import { ReaperturasPage } from '../pages/usuarios/reaperturas';
import { HistorialPage } from '../pages/historial/historial';
import { PendientesRndPage } from '../pages/pendientes-rnd/pendientes-rnd';
import { InicioPage } from '../pages/inicio/inicio';
import { CargaPage } from '../pages/carga/carga';
import { UsuariosPage } from '../pages/usuarios/usuarios';
import { FiscaliasPage } from '../pages/fiscalias/fiscalias';
import { InformesPage } from '../pages/informes/informes';

@Component({
    selector: 'app-main-layout',
    imports: [PendientesRndPage, FormsModule, InicioPage, CargaPage, UsuariosPage, InformesPage, FiscaliasPage, ReaperturasPage, HistorialPage],
    templateUrl: './main-layout.html',
    styleUrl: './main-layout.css'
})
export class MainLayout
{
    private readonly http = inject(HttpClient);
    readonly descargandoTablero = signal(false);
    readonly mensajeTablero = signal('');

    get puedeDescargarTablero() {
        return this.usuario.rol === 'SUPER_USUARIO' || this.usuario.rol === 'CONSULTA';
    }

    readonly filtrosTablero = { anio: '', mes: '', quincena: '', entidad: '', usuario: '' };
    readonly mesesTablero = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    readonly catalogoTablero = signal<{ anios: number[]; entidades: { id: number; nombre: string }[];
        usuarios: { id: number; nombre: string }[] } | null>(null);

    cargarFiltrosTablero() {
        this.catalogoTablero.set(null);
        Object.assign(this.filtrosTablero, { anio: '', mes: '', quincena: '', entidad: '', usuario: '' });
        const acceso = this.usuario.idAcceso;
        this.http.get<NonNullable<ReturnType<typeof this.catalogoTablero>>>('api/informes/completo/tablero-presidencial/filtros').subscribe({
            next: catalogo => { if(this.session.sesion()?.usuario.idAcceso === acceso) this.catalogoTablero.set(catalogo); },
            error: () => { this.mensajeTablero.set('No fue posible cargar los filtros del tablero.'); }
        });
    }

    descargarTablero() {
        if(!this.puedeDescargarTablero || this.descargandoTablero()) return;
        this.desplegable = null;
        this.menuAbierto = false;
        this.descargandoTablero.set(true);
        this.mensajeTablero.set('Generando Tablero Presidencial…');
        this.http.get('api/informes/completo/tablero-presidencial', { responseType: 'blob', params: Object.fromEntries(
            Object.entries(this.filtrosTablero).filter(([, valor]) => valor !== '')) }).subscribe({
            next: archivo => {
                const url = URL.createObjectURL(archivo);
                const enlace = document.createElement('a');
                enlace.href = url;
                enlace.download = 'Tablero_Presidencial.xlsx';
                enlace.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                this.descargandoTablero.set(false);
                this.mensajeTablero.set('');
            },
            error: () => {
                this.descargandoTablero.set(false);
                this.mensajeTablero.set('No fue posible descargar el Tablero Presidencial.');
            }
        });
    }

    readonly session = inject(SessionService);
    private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
    pagina: 'reportes-excel' | 'pendientes-rnd' | 'historial' | 'inicio' | 'carga' | 'reporte-primer-respondiente' | 'reporte-completo' | 'usuarios' | 'fiscalias' | 'reaperturas' = 'inicio';
    desplegable: 'informes' | 'cuenta' | null = null;
    menuAbierto = false;
    readonly cambiandoAcceso = signal(false);
    readonly errorAcceso = signal('');

    get usuario(): Usuario
    {
        return this.session.sesion()!.usuario;
    }

    get puedeCargar()
    {
        return this.usuario.rol === 'PRIMER_RESPONDIENTE' || this.usuario.rol === 'SUPER_USUARIO';
    }

    get puedeFiscalias() { return this.usuario.rol === 'SUPER_USUARIO' || (this.usuario.rol === 'FISCALIA' && (this.usuario.ambito === 'NACIONAL' || (this.usuario.ambito === 'ESTATAL' && !!this.usuario.entidad))); }

    get esInforme()
    {
        return this.pagina === 'reportes-excel' || this.pagina === 'historial' || this.pagina === 'reporte-primer-respondiente' || this.pagina === 'reporte-completo';
    }

    descripcionAcceso(acceso: AccesoUsuario)
    {
        if(acceso.rol === 'FISCALIA') return `Fiscalía · ${acceso.ambito === 'NACIONAL' ? 'Nacional' : 'Entidad ' + acceso.entidad}`;
        return `${acceso.rol.replaceAll('_', ' ')} · ${acceso.institucion || 'Todas las instituciones'} · ${acceso.ambito === 'NACIONAL' ? 'Nacional' : 'Entidad ' + acceso.entidad}`;
    }

    cambiarAcceso(id: number)
    {
        if(this.cambiandoAcceso() || id === this.usuario.idAcceso)
        {
            return;
        }
        this.cambiandoAcceso.set(true);
        this.errorAcceso.set('');
        this.session.cambiarAcceso(id).subscribe({
            next: () =>
            {
                this.navegar('inicio');
                this.cambiandoAcceso.set(false);
            },
            error: () =>
            {
                this.errorAcceso.set('No fue posible cambiar de acceso.');
                this.cambiandoAcceso.set(false);
            }
        });
    }

    alternar(tipo: 'informes' | 'cuenta')
    {
        this.desplegable = this.desplegable === tipo ? null : tipo;
    }

    @HostListener('document:click', ['$event'])
    cerrarFuera(evento: MouseEvent)
    {
        if(!(evento.target instanceof Element) || !this.elemento.nativeElement.contains(evento.target)
            || !evento.target.closest('.nav-desplegable'))
        {
            this.desplegable = null;
        }
    }

    @HostListener('document:keydown.escape')
    cerrarMenus()
    {
        if(!this.desplegable && !this.menuAbierto)
        {
            return;
        }
        const boton = this.menuAbierto ? '#boton-menu' : `#boton-${this.desplegable}`;
        this.desplegable = null;
        this.menuAbierto = false;
        this.elemento.nativeElement.querySelector<HTMLButtonElement>(boton)?.focus();
    }

    salir()
    {
        this.session.cerrar();
    }

    get tituloPagina()
    {
        switch(this.pagina)
        {
            case 'historial': return 'Historial de cargas';
            case 'pendientes-rnd': return 'Pendientes RND';
            case 'carga': return 'Integrar información';
            case 'reporte-primer-respondiente': return 'Reporte primer respondiente';
            case 'reportes-excel': return 'Reportes Excel';
            case 'reporte-completo': return 'Reporte completo';
            case 'fiscalias': return 'Plantilla de fiscalías';
            case 'reaperturas': return 'Reapertura de entregas';
            case 'usuarios': return 'Usuarios';
            default: return 'Inicio';
        }
    }

    navegar(pagina: typeof this.pagina)
    {
        if((pagina === 'fiscalias' && !this.puedeFiscalias)
            || (pagina === 'reporte-primer-respondiente' && this.usuario.rol === 'FISCALIA')
            || ((pagina === 'carga' || pagina === 'pendientes-rnd') && !this.puedeCargar)
            || ((pagina === 'usuarios' || pagina === 'reaperturas') && this.usuario.rol !== 'SUPER_USUARIO')
            || (pagina === 'reporte-completo' && this.usuario.rol === 'PRIMER_RESPONDIENTE'))
        {
            return;
        }
        if(pagina === 'reportes-excel') {
            if(!this.puedeDescargarTablero) return;
            this.cargarFiltrosTablero();
        }
        this.pagina = pagina;
        this.menuAbierto = false;
        this.desplegable = null;
    }
}
