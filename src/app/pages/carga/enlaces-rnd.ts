import { Component, computed, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { DetalleCruceRnd } from '../../core/models/modelos';

@Component({
    selector: 'app-enlaces-rnd',
    imports: [DecimalPipe],
    styles: [`
        details { margin: 1rem 0; }
        summary { cursor: pointer; font-weight: 600; }
        .tabla-scroll { margin-top: .75rem; }
    `],
    template: `
        @if(resultado().enlaces?.length) {
            <details (toggle)="abrir($event)">
                <summary>Ver cómo se localizaron los registros en RND</summary>
                @if(abierto()) {
                    <p>@for(grupo of resultado().metodos; track grupo.metodo) {
                        {{ grupo.metodo }} ({{ grupo.cantidad | number }})@if(!$last) { · }
                    }</p>
                    <div class="tabla-scroll"><table class="tabla-validacion">
                        <thead><tr><th>{{ columna() }}</th><th>Método</th><th>Folio encontrado en RND</th></tr></thead>
                        <tbody>@for(enlace of visibles(); track enlace.referencia) {
                            <tr><td>{{ enlace.referencia }}</td><td>{{ enlace.metodo }}</td><td>{{ enlace.folio }}</td></tr>
                        }</tbody>
                    </table></div>
                    @if(paginas() > 1) {
                        <div class="acciones"><button type="button" class="secundario" (click)="pagina.set(pagina()-1)" [disabled]="pagina() === 1">Anterior</button>
                        <span>Página {{ pagina() }} de {{ paginas() }}</span>
                        <button type="button" class="secundario" (click)="pagina.set(pagina()+1)" [disabled]="pagina() >= paginas()">Siguiente</button></div>
                    }
                }
            </details>
        }
    `
})
export class EnlacesRnd {
    readonly resultado = input.required<DetalleCruceRnd>();
    readonly columna = input.required<string>();
    readonly abierto = signal(false);
    readonly pagina = signal(1);
    readonly paginas = computed(() => Math.ceil((this.resultado().enlaces?.length ?? 0) / 25));
    readonly visibles = computed(() => this.resultado().enlaces?.slice((this.pagina()-1)*25, this.pagina()*25) ?? []);

    abrir(evento: Event) {
        this.abierto.set((evento.currentTarget as HTMLDetailsElement).open);
        this.pagina.set(1);
    }
}
