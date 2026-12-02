import { Injectable, inject, signal } from '@angular/core';
import { SessionService } from './session.service';

export interface AvisoFiscalia {
    inicio: string;
    fin: string;
    revision?: string;
}

@Injectable({ providedIn: 'root' })
export class AvisosFiscaliaService {
    private readonly session = inject(SessionService);
    private readonly vistos = signal(new Map<string, string>());

    private clave(aviso: AvisoFiscalia, entidad = '') {
        const usuario = this.session.sesion()?.usuario;
        return `eficiencia-ministerial.aviso-fiscalia.${usuario?.id}.${usuario?.idAcceso}.${entidad}.${aviso.inicio.slice(0, 10)}.${aviso.fin.slice(0, 10)}`;
    }

    oculto(aviso: AvisoFiscalia, entidad = '') {
        const clave = this.clave(aviso, entidad);
        const revision = aviso.revision ?? '';
        if(this.vistos().get(clave) === revision) return true;
        try {
            return !!revision && localStorage.getItem(clave) === revision;
        } catch {
            return false;
        }
    }

    ocultar(aviso: AvisoFiscalia, entidad = '') {
        const clave = this.clave(aviso, entidad);
        this.vistos.update(vistos => new Map(vistos).set(clave, aviso.revision ?? ''));
        if(aviso.revision) {
            try {
                localStorage.setItem(clave, aviso.revision);
            } catch {
                // El aviso queda oculto en memoria si el navegador bloquea el almacenamiento.
            }
        }
    }
}
