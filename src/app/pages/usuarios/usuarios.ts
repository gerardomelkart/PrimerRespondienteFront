import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { AccesoUsuario, CatalogosUsuarios, Usuario } from '../../core/models/modelos';
import { SessionService } from '../../core/services/session.service';

@Component({
    selector: 'app-usuarios',
    imports: [FormsModule],
    templateUrl: './usuarios.html',
    styleUrl: './usuarios.css'
})
export class UsuariosPage
{
    @ViewChild('editor', { static: true }) private editor!: ElementRef<HTMLDialogElement>;
    @ViewChild('confirmacionEliminar', { static: true }) private confirmacionEliminar!: ElementRef<HTMLDialogElement>;
    readonly porEliminar = signal<Usuario | null>(null);
    readonly errorEliminar = signal('');
    readonly reactivando = signal(false);
    readonly mostrarInactivos = signal(false);
    readonly columnaOrden = signal<'nombre' | 'usuario' | 'tipo' | 'accesos' | 'estado'>('nombre');
    readonly ordenDescendente = signal(false);
    private readonly http = inject(HttpClient);
    readonly session = inject(SessionService);
    readonly ocupado = signal(false);
    readonly cargando = signal(false);
    readonly mensaje = signal('');
    readonly mensajeFormulario = signal('');
    readonly usuarios = signal<Usuario[]>([]);
    readonly catalogos = signal<CatalogosUsuarios>({ entidades: [], instituciones: [], perfiles: [], ambitos: [] });
    readonly busqueda = signal('');
    readonly pagina = signal(1);
    readonly porPagina = 15;
    editando: number | null = null;
    get perfiles()
    {
        return this.catalogos().perfiles;
    }

    perfil(acceso: AccesoUsuario)
    {
        return this.perfiles.find(p => p.codigo === acceso.rol);
    }

    ambitos(acceso: AccesoUsuario)
    {
        const perfil = this.perfil(acceso);
        return perfil ? this.catalogos().ambitos.filter(a => perfil.permiteEstatal || !a.requiereEntidad) : [];
    }

    readonly filtrados = computed(() =>
    {
        const texto = this.normalizar(this.busqueda());
        return this.usuarios().filter(usuario => this.normalizar([
            usuario.nombre, usuario.usuario, this.tipoUsuario(usuario), this.estadoUsuario(usuario),
            ...(usuario.accesos ?? []).map(a => this.descripcion(a))
        ].join(' ')).includes(texto)).sort((a, b) => {
            const columna = this.columnaOrden();
            const valor = (u: Usuario) => columna === 'tipo' ? this.tipoUsuario(u) : columna === 'accesos' ? (u.accesos ?? []).map(a => this.descripcion(a)).join(' ') : columna === 'estado' ? this.estadoUsuario(u) : u[columna];
            const comparacion = valor(a).localeCompare(valor(b), 'es', { sensitivity: 'base', numeric: true });
            return (this.ordenDescendente() ? -comparacion : comparacion) || a.id - b.id;
        });
    });
    readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.filtrados().length / this.porPagina)));
    readonly paginaActual = computed(() => Math.min(this.pagina(), this.totalPaginas()));
    readonly visibles = computed(() => this.filtrados().slice((this.paginaActual() - 1) * this.porPagina, this.paginaActual() * this.porPagina));
    nuevo = this.usuarioVacio();

    constructor()
    {
        this.cargarUsuarios();
    }

    estadoUsuario(usuario: Usuario) { return usuario.eliminado ? 'Eliminado' : usuario.activo ? 'Activo' : 'Inactivo'; }

    ordenar(columna: 'nombre' | 'usuario' | 'tipo' | 'accesos' | 'estado')
    {
        this.ordenDescendente.set(this.columnaOrden() === columna ? !this.ordenDescendente() : false);
        this.columnaOrden.set(columna); this.pagina.set(1);
    }
    indicador(columna: string) { return this.columnaOrden() === columna ? (this.ordenDescendente() ? ' ▼' : ' ▲') : ' ↕'; }
    ariaOrden(columna: string) { return this.columnaOrden() === columna ? (this.ordenDescendente() ? 'descending' : 'ascending') : 'none'; }
    cambiarInactivos(valor: boolean)
    {
        this.mostrarInactivos.set(valor); this.pagina.set(1); this.cargarUsuarios();
    }

    nombrePerfil(rol: string)
    {
        return this.perfiles.find(perfil => perfil.codigo === rol)?.nombre ?? rol;
    }

    contar(rol: string)
    {
        return this.usuarios().filter(u => u.activo && u.accesos?.some(a => a.rol === rol)).length;
    }

    activos()
    {
        return this.usuarios().filter(u => u.activo).length;
    }

    tipoUsuario(usuario: Usuario)
    {
        return [...new Set((usuario.accesos ?? []).map(a => this.nombrePerfil(a.rol)))].sort().join(', ');
    }

    descripcion(acceso: AccesoUsuario)
    {
        const institucion = this.catalogos().instituciones.find(i => i.codigo === acceso.institucion)?.nombre ?? 'Todas las instituciones';
        const alcance = acceso.ambito === 'NACIONAL' ? (acceso.rol === 'FISCALIA' || acceso.moduloConsulta === 'FISCALIA' ? 'Federal · FGR' : 'Nacional') : this.catalogos().entidades.find(e => e.id === acceso.entidad)?.nombre ?? 'Entidad sin catálogo';
        if(acceso.rol === 'CONSULTA')
        {
            const modulo = acceso.moduloConsulta === 'AMBOS' ? 'Ambos módulos' : this.nombrePerfil(acceso.moduloConsulta ?? '');
            return ['Consulta', modulo, acceso.moduloConsulta === 'PRIMER_RESPONDIENTE' ? (acceso.institucion ? institucion : 'Todas las corporaciones') : '', alcance].filter(Boolean).join(' · ');
        }
        return acceso.rol === 'FISCALIA' ? `${this.nombrePerfil(acceso.rol)} · ${alcance}` : `${this.nombrePerfil(acceso.rol)} · ${institucion} · ${alcance}`;
    }

    instituciones(acceso: AccesoUsuario)
    {
        const tipo = acceso.rol === 'CONSULTA' ? 'CORPORACION' : this.perfil(acceso)?.tipoInstitucion;
        return this.catalogos().instituciones.filter(i => !tipo || i.tipo === tipo);
    }

    private normalizar(valor: string)
    {
        return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    accesoVacio(): AccesoUsuario
    {
        return { rol: '', institucion: null, ambito: '', entidad: null };
    }

    usuarioVacio()
    {
        return { usuario: '', nombre: '', password: '', restablecer: false, confirmar: '', activo: true, accesos: [this.accesoVacio()] };
    }

    abrirNuevo()
    {
        this.editando = null;
        this.nuevo = this.usuarioVacio();
        this.mensajeFormulario.set('');
        this.editor.nativeElement.showModal();
    }

    pedirEliminar(usuario: Usuario)
    {
        if(this.ocupado() || usuario.id === this.session.sesion()?.usuario.id) return;
        this.reactivando.set(false);
        this.porEliminar.set(usuario); this.errorEliminar.set('');
        this.confirmacionEliminar.nativeElement.showModal();
    }

    pedirReactivar(usuario: Usuario)
    {
        if(this.ocupado() || (usuario.activo && !usuario.eliminado)) return;
        this.reactivando.set(true); this.porEliminar.set(usuario); this.errorEliminar.set('');
        this.confirmacionEliminar.nativeElement.showModal();
    }

    cancelarEliminar()
    {
        if(this.ocupado()) return;
        this.confirmacionEliminar.nativeElement.close(); this.porEliminar.set(null);
    }

    eliminar()
    {
        const usuario = this.porEliminar();
        if(!usuario || this.ocupado()) return;
        this.ocupado.set(true); this.errorEliminar.set('');
        const operacion = this.reactivando()
            ? this.http.put<{ mensaje: string }>(`api/usuarios/${usuario.id}/reactivar`, {})
            : this.http.delete<{ mensaje: string }>(`api/usuarios/${usuario.id}`);
        operacion.subscribe({
            next: respuesta => {
                this.ocupado.set(false); this.cancelarEliminar();
                this.mensaje.set(respuesta.mensaje); this.cargarUsuarios();
            },
            error: (error: HttpErrorResponse) => { this.ocupado.set(false); this.errorEliminar.set(this.detalleError(error)); }
        });
    }

    editar(usuario: Usuario)
    {
        if(usuario.eliminado) return;
        this.editando = usuario.id;
        this.nuevo = { usuario: usuario.usuario, nombre: usuario.nombre, password: '', restablecer: false, confirmar: '', activo: usuario.activo !== false,
            accesos: (usuario.accesos ?? []).map(a => ({ ...a })) };
        this.mensajeFormulario.set('');
        this.editor.nativeElement.showModal();
    }

    cambiarPerfil(acceso: AccesoUsuario)
    {
        acceso.moduloConsulta = null;
        acceso.institucion = null;
        acceso.ambito = '';
        acceso.entidad = null;
        const ambitos = this.ambitos(acceso);
        if(!ambitos.some(a => a.codigo === acceso.ambito))
        {
            acceso.ambito = ambitos.length === 1 ? ambitos[0].codigo : '';
            acceso.entidad = null;
        }
    }

    cerrarEditor()
    {
        if(!this.ocupado())
        {
            this.editor.nativeElement.close();
            this.nuevo = this.usuarioVacio();
        }
    }

    cancelarCierre(evento: Event)
    {
        evento.preventDefault();
        this.cerrarEditor();
    }

    buscar(texto: string)
    {
        this.busqueda.set(texto);
        this.pagina.set(1);
    }

    cargarUsuarios()
    {
        this.cargando.set(true);
        forkJoin({ usuarios: this.http.get<Usuario[]>('api/usuarios', { params: { incluirInactivos: this.mostrarInactivos() } }), catalogos: this.http.get<CatalogosUsuarios>('api/catalogos/usuarios') }).subscribe({
            next: datos =>
            {
                this.usuarios.set(datos.usuarios);
                this.catalogos.set(datos.catalogos);
                this.cargando.set(false);
            },
            error: error =>
            {
                this.cargando.set(false);
                this.mensaje.set(this.detalleError(error));
            }
        });
    }

    alternarPassword()
    {
        this.nuevo.restablecer = !this.nuevo.restablecer;
        this.nuevo.password = this.nuevo.confirmar = '';
        this.mensajeFormulario.set('');
    }

    guardarUsuario()
    {
        if(this.ocupado())
        {
            return;
        }
        this.ocupado.set(true);
        this.mensajeFormulario.set('');
        const accesos = this.nuevo.accesos.map(a => ({ ...a, entidad: a.ambito === 'ESTATAL' ? a.entidad : null }));
        const datos = { usuario: this.nuevo.usuario, nombre: this.nuevo.nombre, activo: this.nuevo.activo, accesos };
        const temporal = this.editando !== null && this.nuevo.restablecer;
        const operacion = this.editando === null
            ? this.http.post('api/usuarios', { ...datos, ...accesos[0], accesos, password: this.nuevo.password })
            : this.http.put(`api/usuarios/${this.editando}`, temporal
                ? { ...datos, passwordTemporal: this.nuevo.password, confirmacion: this.nuevo.confirmar }
                : datos);
        const propia = this.editando === this.session.sesion()?.usuario.id;
        operacion.subscribe({
            next: () =>
            {
                this.ocupado.set(false);
                this.cerrarEditor();
                if(propia)
                {
                    this.session.cerrar();
                    return;
                }
                this.mensaje.set(temporal ? 'Contraseña temporal guardada. El usuario deberá cambiarla al ingresar.' : 'Usuario guardado. Los cambios de permisos se aplican a sus próximas solicitudes.');
                this.cargarUsuarios();
            },
            error: error =>
            {
                this.ocupado.set(false);
                this.mensajeFormulario.set(this.detalleError(error));
            }
        });
    }

    private detalleError(error: HttpErrorResponse)
    {
        return error.error?.mensaje ?? (error.status === 0 ? 'No se pudo conectar con la API.' : error.status === 401 ? 'La sesión venció.' : error.status === 403 ? 'No tiene permisos para esta operación.' : 'No fue posible completar la operación. Revise los datos e intente de nuevo.');
    }
}
