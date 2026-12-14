import { Directive, input, output, signal } from '@angular/core';

@Directive({
    selector: '[arrastreExcel]',
    host: {
        '[class.arrastrando]': 'activo()',
        '(dragenter)': 'sobre($event)',
        '(dragover)': 'sobre($event)',
        '(dragleave)': 'salir($event)',
        '(drop)': 'soltar($event)',
        '(document:dragover)': 'proteger($event)',
        '(document:drop)': 'proteger($event)'
    }
})
export class ArrastreExcel
{
    readonly arrastreExcel = input.required<boolean>();
    readonly archivoSoltado = output<File>();
    readonly avisoArrastre = output<string>();
    readonly activo = signal(false);

    proteger(evento: DragEvent)
    {
        if(evento.dataTransfer?.types.includes('Files'))
        {
            evento.preventDefault();
            evento.dataTransfer.dropEffect = 'none';
            this.activo.set(false);
        }
    }

    sobre(evento: DragEvent)
    {
        evento.preventDefault();
        evento.stopPropagation();
        this.activo.set(this.arrastreExcel());
        if(evento.dataTransfer) evento.dataTransfer.dropEffect = 'copy';
    }

    salir(evento: DragEvent)
    {
        const zona = evento.currentTarget as HTMLElement;
        if(evento.relatedTarget instanceof Node && zona.contains(evento.relatedTarget)) return;
        this.activo.set(false);
    }

    soltar(evento: DragEvent)
    {
        evento.preventDefault();
        evento.stopPropagation();
        this.activo.set(false);
        if(!this.arrastreExcel()) return;

        const datos = evento.dataTransfer;
        if(!datos) return;
        const archivos = datos.files.length ? Array.from(datos.files) : Array.from(datos.items)
            .filter(item => item.kind === 'file')
            .map(item => item.getAsFile());
        if(archivos.length !== 1 || !archivos[0])
        {
            this.avisoArrastre.emit('Arrastra un solo archivo Excel (.xlsx) desde tu equipo.');
            return;
        }
        this.archivoSoltado.emit(archivos[0]);
    }
}
