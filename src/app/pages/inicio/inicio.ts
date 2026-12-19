import { Component, inject, output } from '@angular/core';
import { SessionService } from '../../core/services/session.service';

@Component({
    selector: 'app-inicio',
    templateUrl: './inicio.html',
    styleUrl: './inicio.css'
})
export class InicioPage
{
    readonly session = inject(SessionService);
    get puedeCargar()
    {
        const rol = this.session.sesion()!.usuario.rol;
        return rol === 'PRIMER_RESPONDIENTE' || rol === 'SUPER_USUARIO';
    }

    get esSuper() { return this.session.sesion()!.usuario.rol === 'SUPER_USUARIO'; }

    get puedeFiscalias()
    {
        const usuario = this.session.sesion()!.usuario;
        return this.esSuper || (usuario.rol === 'FISCALIA'
            && (usuario.ambito === 'NACIONAL' || (usuario.ambito === 'ESTATAL' && !!usuario.entidad)));
    }

    readonly ir = output<'reportes-excel' | 'historial-pr' | 'historial-fiscalia' | 'reaperturas' | 'carga' | 'pendientes-rnd' | 'fiscalias' | 'reporte-primer-respondiente' | 'reporte-completo' | 'usuarios'>();
}
