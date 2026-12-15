import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, tap, throwError } from 'rxjs';
import { Sesion } from '../models/modelos';

@Injectable({ providedIn: 'root' })
export class SessionService
{
    private readonly http = inject(HttpClient);
    private readonly clave = 'eficiencia-ministerial.sesion';
    private readonly claveActividad = 'eficiencia-ministerial.actividad';
    private readonly limiteInactividad = 10 * 60_000;
    private ultimaActividad = 0;
    private actividadGuardada = 0;
    private temporizador?: ReturnType<typeof setTimeout>;
    private eventos?: AbortController;
    readonly avisoInactividad = signal(false);
    readonly sesion = signal<Sesion | null>(this.recuperar());

    constructor()
    {
        if(this.sesion()) this.vigilar();
    }

    sesionActiva(): Sesion | null
    {
        const sesion = this.sesion();
        if(sesion && this.tiempoRestante(sesion) <= 0)
        {
            this.detectarInactividad(sesion);
            this.cerrar();
            return null;
        }
        return sesion;
    }

    private detectarInactividad(sesion: Sesion)
    {
        const limite = this.ultimaActividad + this.limiteInactividad;
        this.avisoInactividad.set(limite <= Date.now() && limite <= Date.parse(sesion.venceUtc));
    }

    private tiempoRestante(sesion: Sesion): number
    {
        return Math.min(this.ultimaActividad + this.limiteInactividad, Date.parse(sesion.venceUtc)) - Date.now();
    }

    private registrarActividad = () =>
    {
        if(!this.sesionActiva()) return;
        this.ultimaActividad = Date.now();
        if(this.ultimaActividad - this.actividadGuardada >= 1000) this.persistirActividad();
    };

    private persistirActividad()
    {
        this.actividadGuardada = this.ultimaActividad;
        try {
            sessionStorage.setItem(this.claveActividad, String(this.ultimaActividad));
        } catch {
            // La sesión en memoria sigue teniendo vencimiento.
        }
    }

    private vigilar()
    {
        if(!this.eventos)
        {
            this.eventos = new AbortController();
            const signal = this.eventos.signal;
            for(const evento of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'])
                window.addEventListener(evento, this.registrarActividad, { signal, passive: true, capture: true });
            document.addEventListener('visibilitychange', () => this.sesionActiva(), { signal });
            window.addEventListener('pagehide', () => this.persistirActividad(), { signal });
            window.addEventListener('offline', () => this.cerrar(), { signal });
        }
        clearTimeout(this.temporizador);
        const sesion = this.sesionActiva();
        if(sesion) this.temporizador = setTimeout(() => this.vigilar(), this.tiempoRestante(sesion));
    }

    private recuperar(): Sesion | null
    {
        try {
            const datos = sessionStorage.getItem(this.clave);
            if (!datos) return null;
            const sesion: Sesion = JSON.parse(datos);
            const guardada = Number(sessionStorage.getItem(this.claveActividad));
            const ahora = Date.now();
            this.ultimaActividad = guardada > 0 && guardada <= ahora ? guardada : ahora;
            if (sesion?.token && sesion.usuario && this.tiempoRestante(sesion) > 0)
            {
                this.persistirActividad();
                return sesion;
            }
            if(sesion?.token && sesion.usuario) this.detectarInactividad(sesion);
            sessionStorage.removeItem(this.clave);
            sessionStorage.removeItem(this.claveActividad);
        } catch {
            // El navegador puede bloquear el almacenamiento de la pestaña.
        }
        return null;
    }

    private guardar(sesion: Sesion | null)
    {
        this.sesion.set(sesion);
        try {
            if (sesion) sessionStorage.setItem(this.clave, JSON.stringify(sesion));
            else {
                sessionStorage.removeItem(this.clave);
                sessionStorage.removeItem(this.claveActividad);
            }
        } catch {
            // Con almacenamiento bloqueado, la sesión continúa en memoria.
        }
        if(sesion)
        {
            this.avisoInactividad.set(false);
            this.ultimaActividad = Date.now();
            this.persistirActividad();
            this.vigilar();
        }
        else
        {
            clearTimeout(this.temporizador);
            this.eventos?.abort();
            this.eventos = undefined;
        }
    }

    permiteInforme(modulo: 'PRIMER_RESPONDIENTE' | 'FISCALIA')
    {
        const u = this.sesion()?.usuario;
        return u?.rol === 'SUPER_USUARIO' || u?.rol === modulo
            || (u?.rol === 'CONSULTA' && (u.moduloConsulta === modulo || u.moduloConsulta === 'AMBOS'));
    }

    login(usuario: string, password: string)
    {
        return this.http.post<Sesion>('api/auth/login', { usuario, password }).pipe(tap(sesion => this.guardar(sesion)));
    }

    cambiarPassword(passwordActual: string, passwordNueva: string, confirmacion: string)
    {
        const token = this.sesionActiva()?.token;
        return this.http.post<Sesion>('api/auth/cambiar-password', { passwordActual, passwordNueva, confirmacion })
            .pipe(tap(sesion => { if(token && this.sesionActiva()?.token === token) this.guardar(sesion); }));
    }

    cambiarAcceso(idAcceso: number)
    {
        const token = this.sesionActiva()?.token;
        return this.http.post<Sesion>('api/auth/acceso', { idAcceso })
            .pipe(tap(sesion => { if(token && this.sesionActiva()?.token === token) this.guardar(sesion); }));
    }

    cerrar()
    {
        this.guardar(null);
    }
}

export const authInterceptor: HttpInterceptorFn = (request, next) =>
{
    const session = inject(SessionService);
    const sesion = session.sesionActiva();
    const esApi = request.url.startsWith('api/');
    if(sesion && esApi)
    {
        request = request.clone({ setHeaders: { Authorization: `Bearer ${sesion.token}` } });
    }
    return next(request).pipe(catchError((error: HttpErrorResponse) =>
    {
        const apiInaccesible = [0, 502, 503, 504].includes(error.status);
        if(esApi && sesion && session.sesion()?.token === sesion.token && request.url !== 'api/auth/login'
            && (error.status === 401 || apiInaccesible))
        {
            session.cerrar();
        }
        return throwError(() => error);
    }));
};
