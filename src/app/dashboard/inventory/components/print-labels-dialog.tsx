'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Printer, Loader2 } from 'lucide-react';
import type { ProductItem } from '@/lib/types';
import { generateLabelImages, viewOrPrintLabels } from '@/lib/label-generator';
import { useToast } from '@/hooks/use-toast';

interface PrintLabelsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductItem[];
}

export function PrintLabelsDialog({ open, onOpenChange, products }: PrintLabelsDialogProps) {
  const [filter, setFilter] = useState<'system' | 'factory' | 'all'>('system');
  const [isGenerating, setIsGenerating] = useState(false);
  const { toast } = useToast();

  const handleGenerate = () => {
    setIsGenerating(true);
    try {
        let filteredProducts = [...products];
        
        if (filter === 'system') {
          filteredProducts = products.filter(p => p.isBarcodeGenerated);
        } else if (filter === 'factory') {
          filteredProducts = products.filter(p => !p.isBarcodeGenerated);
        }

        const itemsWithBarcodes = filteredProducts.filter(p => p.barcodes && p.barcodes.length > 0);

        if (itemsWithBarcodes.length === 0) {
          toast({
            variant: 'destructive',
            title: 'No hay productos',
            description: 'No se encontraron productos que coincidan con el filtro seleccionado.'
          });
          setIsGenerating(false);
          return;
        }

        const labelImages = generateLabelImages(itemsWithBarcodes);
        viewOrPrintLabels(labelImages);
        onOpenChange(false);
    } catch (error) {
        toast({
            variant: 'destructive',
            title: 'Error',
            description: 'Ocurrió un error al generar las etiquetas.'
        });
    } finally {
        setIsGenerating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Generar Etiquetas</DialogTitle>
          <DialogDescription>
            Seleccione qué tipo de etiquetas desea generar para este lote de mercancía.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <RadioGroup value={filter} onValueChange={(v) => setFilter(v as any)} className="space-y-3">
            <div 
                className={`flex items-start space-x-3 border p-3 rounded-md cursor-pointer hover:bg-muted/50 transition-colors ${filter === 'system' ? 'border-primary bg-primary/5' : ''}`}
                onClick={() => setFilter('system')}
            >
              <RadioGroupItem value="system" id="system" className="mt-1" />
              <Label htmlFor="system" className="flex-1 cursor-pointer">
                <span className="font-bold block">Solo generadas por el sistema</span>
                <span className="text-xs text-muted-foreground">Recomendado para artículos nuevos sin código propio.</span>
              </Label>
            </div>
            <div 
                className={`flex items-start space-x-3 border p-3 rounded-md cursor-pointer hover:bg-muted/50 transition-colors ${filter === 'factory' ? 'border-primary bg-primary/5' : ''}`}
                onClick={() => setFilter('factory')}
            >
              <RadioGroupItem value="factory" id="factory" className="mt-1" />
              <Label htmlFor="factory" className="flex-1 cursor-pointer">
                <span className="font-bold block">Solo códigos de fábrica</span>
                <span className="text-xs text-muted-foreground">Use esto si los códigos originales no son legibles por el escáner.</span>
              </Label>
            </div>
            <div 
                className={`flex items-start space-x-3 border p-3 rounded-md cursor-pointer hover:bg-muted/50 transition-colors ${filter === 'all' ? 'border-primary bg-primary/5' : ''}`}
                onClick={() => setFilter('all')}
            >
              <RadioGroupItem value="all" id="all" className="mt-1" />
              <Label htmlFor="all" className="flex-1 cursor-pointer">
                <span className="font-bold block">Todos los productos (Ambos)</span>
                <span className="text-xs text-muted-foreground">Genera una etiqueta para cada artículo presente en el lote.</span>
              </Label>
            </div>
          </RadioGroup>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isGenerating}>Cancelar</Button>
          <Button onClick={handleGenerate} className="gap-2" disabled={isGenerating}>
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
            Generar Etiquetas
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
