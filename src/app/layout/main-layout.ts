import { AvisoFiscalia } from './aviso-fiscalia';
import { NgClass } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, viewChild, ElementRef, HostListener, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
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
    imports: [AvisoFiscalia, NgClass, PendientesRndPage, FormsModule, InicioPage, CargaPage, UsuariosPage, InformesPage, FiscaliasPage, ReaperturasPage, HistorialPage],
    templateUrl: './main-layout.html',
    styleUrl: './main-layout.css'
})
export class MainLayout
{
    private readonly http = inject(HttpClient);
    private crearReporte(titulo: string, descripcion: string, icono: string, ruta: string, archivo: string) {
        return {
            titulo, descripcion, icono, ruta, archivo,
            filtros: { anio: '', mes: '', quincena: '', entidad: '' },
            catalogo: signal<{ anios: number[]; entidades: { id: number; nombre: string }[] } | null>(null),
            cargando: signal(false),
            solicitudFiltros: 0,
            descargando: signal(false),
            mensaje: signal('')
        };
    }

    readonly detenciones = this.crearReporte('Detenciones', 'Descarga las detenciones reportadas y el resultado de su cruce con RND.',
        'fa-file-excel', 'api/informes/detenciones', 'Detenciones.xlsx');
    readonly tablero = this.crearReporte('Tablero Presidencial', 'Resumen de detenidos localizados en RND por corporación, entidad, municipio y fecha.',
        'fa-chart-column', 'api/informes/completo/tablero-presidencial', 'Tablero_Presidencial.xlsx');

    get reportes() {
        const reportes = [];
        if(this.usuario.rol !== 'CONSULTA' || this.session.permiteInforme('PRIMER_RESPONDIENTE')) reportes.push(this.detenciones);
        if(this.usuario.rol === 'SUPER_USUARIO' || (this.usuario.rol === 'CONSULTA' && this.session.permiteInforme('FISCALIA')))
            reportes.push(this.tablero);
        return reportes;
    }

    readonly meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    cargarFiltros(reporte: typeof this.detenciones) {
        const solicitud = ++reporte.solicitudFiltros;
        reporte.cargando.set(true);
        reporte.catalogo.set(null);
        reporte.mensaje.set('');
        Object.assign(reporte.filtros, { anio: '', mes: '', quincena: '', entidad: '' });
        const acceso = this.usuario.idAcceso;
        this.http.get<NonNullable<ReturnType<typeof reporte.catalogo>>>(reporte.ruta + '/filtros').subscribe({
            next: catalogo => {
                if(solicitud !== reporte.solicitudFiltros) return;
                if(this.session.sesion()?.usuario.idAcceso === acceso) reporte.catalogo.set(catalogo);
                reporte.cargando.set(false);
            },
            error: () => {
                if(solicitud !== reporte.solicitudFiltros) return;
                if(this.session.sesion()?.usuario.idAcceso === acceso) reporte.mensaje.set('No fue posible cargar los filtros.');
                reporte.cargando.set(false);
            }
        });
    }

    descargarReporte(reporte: typeof this.detenciones, espera: HTMLDialogElement) {
        if(!this.reportes.includes(reporte) || reporte.descargando() || espera.open) return;
        const acceso = this.usuario.idAcceso;
        reporte.descargando.set(true);
        reporte.mensaje.set('');
        espera.showModal();
        const params = Object.fromEntries(Object.entries(reporte.filtros).filter(([, valor]) => valor !== ''));
        this.http.get(reporte.ruta, { responseType: 'blob', params }).pipe(
            finalize(() => {
                reporte.descargando.set(false);
                espera.close();
            })
        ).subscribe({
            next: archivo => {
                if(this.session.sesion()?.usuario.idAcceso !== acceso) return;
                const url = URL.createObjectURL(archivo);
                const enlace = document.createElement('a');
                enlace.href = url;
                enlace.download = reporte.archivo;
                enlace.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            },
            error: () => {
                if(this.session.sesion()?.usuario.idAcceso === acceso) reporte.mensaje.set('No fue posible descargar el reporte.');
            }
        });
    }

    readonly session = inject(SessionService);
    private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
    pagina: 'reportes-excel' | 'pendientes-rnd' | 'historial-pr' | 'historial-fiscalia' | 'inicio' | 'carga' | 'reporte-primer-respondiente' | 'reporte-completo' | 'usuarios' | 'fiscalias' | 'reaperturas' = 'inicio';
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
        return this.pagina === 'reportes-excel' || this.pagina === 'historial-pr' || this.pagina === 'historial-fiscalia' || this.pagina === 'reporte-primer-respondiente' || this.pagina === 'reporte-completo';
    }

    descripcionAcceso(acceso: AccesoUsuario)
    {
        if(acceso.rol === 'CONSULTA')
        {
            const modulo = acceso.moduloConsulta === 'AMBOS' ? 'Ambos módulos' : acceso.moduloConsulta === 'FISCALIA' ? 'Fiscalía' : 'Primer Respondiente';
            return ['Consulta', modulo, acceso.institucion, acceso.entidad ? 'Entidad ' + acceso.entidad : 'Nacional'].filter(Boolean).join(' · ');
        }
        if(acceso.rol === 'FISCALIA') return `Fiscalía · ${acceso.ambito === 'NACIONAL' ? 'Nacional' : 'Entidad ' + acceso.entidad}`;
        return `${acceso.rol.replaceAll('_', ' ')} · ${acceso.institucion || 'Todas las instituciones'} · ${acceso.ambito === 'NACIONAL' ? 'Nacional' : 'Entidad ' + acceso.entidad}`;
    }

    private readonly administracion = viewChild(ReaperturasPage);

    cambiarAcceso(id: number)
    {
        if(this.cambiandoAcceso() || id === this.usuario.idAcceso)
        {
            return;
        }
        if(this.administracion()?.puedeSalir() === false) return;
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
            case 'historial-pr': return 'Historial de cargas de Primer Respondiente';
            case 'historial-fiscalia': return 'Historial de cargas de Fiscalía';
            case 'pendientes-rnd': return 'Pendientes RND';
            case 'carga': return 'Integrar información';
            case 'reporte-primer-respondiente': return 'Reporte primer respondiente';
            case 'reportes-excel': return 'Reportes Excel';
            case 'reporte-completo': return 'Reporte completo';
            case 'fiscalias': return 'Plantilla de fiscalías';
            case 'reaperturas': return 'Administración de cargas';
            case 'usuarios': return 'Usuarios';
            default: return 'Inicio';
        }
    }

    navegar(pagina: typeof this.pagina)
    {
        if((pagina === 'historial-pr' && !this.session.permiteInforme('PRIMER_RESPONDIENTE'))
            || (pagina === 'historial-fiscalia' && !this.session.permiteInforme('FISCALIA'))
            || (pagina === 'fiscalias' && !this.puedeFiscalias)
            || (pagina === 'reporte-primer-respondiente' && !this.session.permiteInforme('PRIMER_RESPONDIENTE'))
            || ((pagina === 'carga' || pagina === 'pendientes-rnd') && !this.puedeCargar)
            || ((pagina === 'usuarios' || pagina === 'reaperturas') && this.usuario.rol !== 'SUPER_USUARIO')
            || (pagina === 'reporte-completo' && !this.session.permiteInforme('FISCALIA')))
        {
            return;
        }
        if(pagina !== this.pagina && !this.cambiandoAcceso() && this.administracion()?.puedeSalir() === false) return;
        if(pagina === 'reportes-excel') this.reportes.forEach(reporte => this.cargarFiltros(reporte));
        this.pagina = pagina;
        this.menuAbierto = false;
        this.desplegable = null;
    }
}
