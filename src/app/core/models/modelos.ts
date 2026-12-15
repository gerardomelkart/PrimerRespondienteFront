export interface AccesoUsuario
{
    id?: number;
    rol: string;
    moduloConsulta?: string | null;
    institucion: string | null;
    ambito: string;
    entidad: number | null;
}

export interface Perfil
{
    codigo: string;
    nombre: string;
    tipoInstitucion: string | null;
    requiereInstitucion: boolean;
    permiteEstatal: boolean;
}

export interface CatalogosCarga
{
    periodos: { id: number; inicio: string; fin: string; nombre: string }[];
    limites: { maximoBytes: number; maximoFilas: number };
}

export interface CatalogosUsuarios
{
    perfiles: Perfil[];
    ambitos: { codigo: string; nombre: string; requiereEntidad: boolean }[];
    entidades: { id: number; nombre: string }[];
    instituciones: { codigo: string; nombre: string; tipo: string }[];
}

export interface Usuario
{
    debeCambiarPassword: boolean;
    activo?: boolean;
    eliminado?: boolean;
    idAcceso?: number;
    accesos?: AccesoUsuario[];
    id: number;
    usuario: string;
    nombre: string;
    rol: string;
    moduloConsulta?: string | null;
    institucion: string | null;
    ambito: string;
    entidad: number | null;
}

export interface Sesion
{
    token: string;
    venceUtc: string;
    usuario: Usuario;
}

export interface Carga
{
    id: string;
    folio: string;
    institucion: string;
    nombreArchivo: string;
    periodoInicio: string;
    periodoFin: string;
    estado: string;
    totalRegistros: number;
    creadoUtc: string;
    confirmadoUtc: string;
}

export interface DetalleCruceRnd {
    enlaces?: { referencia: number; metodo: string; folio: string }[];
    metodos?: { metodo: string; cantidad: number }[];
}

export interface Validacion extends DetalleCruceRnd
{
    cruces?: IncidenciaValidacion[] | null;
    valido: boolean;
    idCarga: string | null;
    ampliacion?: { folio: string; total: number; omitidos: number } | null;
    reposicion?: boolean;
    totalRegistros: number;
    errores: { fila: number; campo: string; mensaje: string; valor?: string | null; cruce?: string | null }[];
    avisos: (string | { fila: number; campo: string; mensaje: string; valor?: string | null; cruce?: string | null })[];
}

export interface IncidenciaValidacion
{
    cruce?: string | null;
    valor?: string | null;
    tipo: string;
    fila: number | null;
    campo: string;
    mensaje: string;
}
