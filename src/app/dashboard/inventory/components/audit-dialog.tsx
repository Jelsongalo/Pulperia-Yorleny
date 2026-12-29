'use client';

import { useState, useMemo, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, writeBatch, collection } from 'firebase/firestore';
import type { ProductItem, AuditItem, InventoryAudit } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { Loader2, ClipboardCheck, AlertTriangle, CheckCircle2, ChevronRight, ChevronLeft, LayoutGrid, ListTodo, Save, MessageSquare, Barcode } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const auditSchema = z.object({
  notes: z.string().optional(),
  counts: z.record(z.string(), z.coerce.number().min(0)),
  itemNotes: z.record(z.string(), z.string().optional()),
  auditedIds: z.array(z.string()).default([]),
});

interface AuditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductItem[];
  existingAudit?: InventoryAudit | null;
  onSuccess?: () => void;
}

export function AuditDialog({ open, onOpenChange, products, existingAudit, onSuccess }: AuditDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mode, setAuditMode] = useState<'grid' | 'guided'>('grid');
  const [currentStep, setCurrentStep] = useState(0);

  // Initialize values from existing audit or system defaults
  const defaultValues = useMemo(() => {
    const counts: Record<string, number> = {};
    const itemNotes: Record<string, string> = {};
    const auditedIds: string[] = [];
    
    if (existingAudit) {
        existingAudit.items.forEach(item => {
            counts[item.productId] = item.countedStock;
            itemNotes[item.productId] = item.itemNotes || '';
            if (item.isAudited) auditedIds.push(item.productId);
        });
        return { 
            notes: existingAudit.notes || '', 
            counts, 
            itemNotes,
            auditedIds 
        };
    }

    products.forEach(p => {
        counts[p.id] = p.stockQuantity;
        itemNotes[p.id] = '';
    });
    return { notes: '', counts, itemNotes, auditedIds: [] };
  }, [products, existingAudit]);

  const form = useForm<z.infer<typeof auditSchema>>({
    resolver: zodResolver(auditSchema),
    defaultValues,
  });

  useEffect(() => {
    if (open) {
        form.reset(defaultValues);
        if (existingAudit?.lastUpdatedIndex !== undefined) {
            setCurrentStep(existingAudit.lastUpdatedIndex);
            setAuditMode('guided');
        } else {
            setCurrentStep(0);
            setAuditMode('grid');
        }
    }
  }, [open, defaultValues, existingAudit, form]);

  const watchedCounts = form.watch('counts');
  const watchedItemNotes = form.watch('itemNotes');
  const auditedIds = form.watch('auditedIds');
  
  const progress = products.length > 0 ? (auditedIds.length / products.length) * 100 : 0;
  const currentProduct = products[currentStep];

  async function handleSave(status: 'draft' | 'completed') {
    if (!firestore || !currentUserProfile || !activeBranchId) return;

    setIsSubmitting(true);
    try {
      const batch = writeBatch(firestore);
      const auditRef = existingAudit 
        ? doc(firestore, 'inventory_audits', existingAudit.id) 
        : doc(collection(firestore, 'inventory_audits'));
      
      const now = new Date().toISOString();
      const values = form.getValues();

      const auditItems: AuditItem[] = products.map(p => {
          const counted = values.counts[p.id] ?? p.stockQuantity;
          const note = values.itemNotes[p.id] || '';
          const isAudited = values.auditedIds.includes(p.id);
          return {
              productId: p.id,
              productName: p.name,
              loteName: p.inventoryLoteName,
              systemStock: p.stockQuantity,
              countedStock: counted,
              difference: counted - p.stockQuantity,
              itemNotes: note,
              isAudited
          };
      });

      // CRITICAL FIX: Ensure no 'undefined' fields are sent to Firestore
      const auditData: any = {
        id: auditRef.id,
        branchId: activeBranchId,
        auditDate: now,
        performedByUserId: currentUserProfile.id,
        performedByUserName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        items: auditItems,
        status,
      };

      if (values.notes) {
        auditData.notes = values.notes;
      }

      if (mode === 'guided') {
        auditData.lastUpdatedIndex = currentStep;
      }

      batch.set(auditRef, auditData);

      await batch.commit();

      toast({
        title: status === 'completed' ? 'Auditoría Finalizada' : 'Progreso Guardado',
        description: status === 'completed' 
            ? 'Se ha registrado el conteo oficial.' 
            : 'Se ha guardado el estado de los artículos auditados en un borrador.',
      });
      
      if (status === 'completed') {
          onOpenChange(false);
          form.reset();
      }
      onSuccess?.();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al procesar auditoría',
        description: error.message || 'No se pudo guardar el registro.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const markAsAudited = (id: string) => {
      if (!auditedIds.includes(id)) {
          form.setValue('auditedIds', [...auditedIds, id]);
      }
  };

  const nextStep = () => {
      if (currentProduct) {
          markAsAudited(currentProduct.id);
      }
      if (currentStep < products.length - 1) {
          setCurrentStep(currentStep + 1);
      }
  };

  const prevStep = () => {
      if (currentStep > 0) {
          setCurrentStep(currentStep - 1);
      }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl h-[90vh] flex flex-col p-0 overflow-hidden">
        {/* Header - Fixed */}
        <div className="flex-none p-6 border-b bg-muted/30">
            <DialogHeader>
                <div className="flex items-center justify-between">
                    <DialogTitle className="flex items-center gap-2">
                        <ClipboardCheck className="h-5 w-5 text-primary" />
                        Auditoría de Inventario {existingAudit ? '(Borrador)' : ''}
                    </DialogTitle>
                    <div className="flex bg-background border rounded-lg p-1">
                        <Button 
                            variant={mode === 'grid' ? 'secondary' : 'ghost'} 
                            size="sm" 
                            className="h-8 gap-2"
                            onClick={() => setAuditMode('grid')}
                        >
                            <LayoutGrid className="h-4 w-4" /> Lista
                        </Button>
                        <Button 
                            variant={mode === 'guided' ? 'secondary' : 'ghost'} 
                            size="sm" 
                            className="h-8 gap-2"
                            onClick={() => setAuditMode('guided')}
                        >
                            <ListTodo className="h-4 w-4" /> Paso a Paso
                        </Button>
                    </div>
                </div>
                <DialogDescription>
                    {mode === 'grid' 
                        ? 'Contabilice físicamente los artículos de forma libre en la tabla.' 
                        : 'Controle el inventario artículo por artículo de forma limpia.'}
                </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-1">
                <div className="flex justify-between text-[10px] font-bold uppercase text-muted-foreground tracking-widest">
                    <span>Progreso del Conteo Local</span>
                    <span>{auditedIds.length} de {products.length} artículos</span>
                </div>
                <Progress value={progress} className="h-2" />
            </div>
        </div>

        {/* Content - Scrollable */}
        <div className="flex-1 overflow-y-auto">
            <Form {...form}>
                <form className="px-6 py-4 space-y-6">
                    {mode === 'grid' ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Producto / Lote</TableHead>
                                    <TableHead className="text-right">Sistema</TableHead>
                                    <TableHead className="w-32 text-center">Conteo Físico</TableHead>
                                    <TableHead className="text-right">Dif.</TableHead>
                                    <TableHead className="w-10"></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {products.map((p) => {
                                    const diff = (watchedCounts[p.id] ?? p.stockQuantity) - p.stockQuantity;
                                    const isDone = auditedIds.includes(p.id);
                                    return (
                                    <TableRow key={p.id} className={isDone ? 'bg-primary/5' : ''}>
                                        <TableCell>
                                            <div className="font-medium text-sm">{p.name}</div>
                                            <div className="flex flex-wrap items-center gap-2 mt-1">
                                                <div className="text-[10px] text-muted-foreground uppercase font-bold">{p.inventoryLoteName}</div>
                                                <div className="text-[10px] text-primary flex items-center gap-1"><Barcode className="h-2.5 w-2.5" /> {p.barcodes?.join(', ') || 'Sin código'}</div>
                                            </div>
                                            <FormField
                                                control={form.control}
                                                name={`itemNotes.${p.id}`}
                                                render={({ field }) => (
                                                    <FormControl>
                                                        <Input 
                                                            placeholder="Añadir observación..." 
                                                            className="h-7 text-[10px] mt-1 border-dashed"
                                                            {...field}
                                                            onChange={(e) => {
                                                                field.onChange(e);
                                                                markAsAudited(p.id);
                                                            }}
                                                        />
                                                    </FormControl>
                                                )}
                                            />
                                        </TableCell>
                                        <TableCell className="text-right font-mono text-muted-foreground">{p.stockQuantity}</TableCell>
                                        <TableCell>
                                            <FormField
                                                control={form.control}
                                                name={`counts.${p.id}`}
                                                render={({ field }) => (
                                                    <FormControl>
                                                        <Input 
                                                            type="number" 
                                                            className="h-8 text-center font-bold" 
                                                            {...field}
                                                            onChange={(e) => {
                                                                field.onChange(e);
                                                                markAsAudited(p.id);
                                                            }}
                                                        />
                                                    </FormControl>
                                                )}
                                            />
                                        </TableCell>
                                        <TableCell className={`text-right font-bold font-mono ${diff === 0 ? 'text-muted-foreground' : diff > 0 ? 'text-blue-600' : 'text-destructive'}`}>
                                            {diff > 0 ? `+${diff}` : diff}
                                        </TableCell>
                                        <TableCell>
                                            {isDone && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                                        </TableCell>
                                    </TableRow>
                                )})}
                            </TableBody>
                        </Table>
                    ) : (
                        <div className="max-w-2xl mx-auto py-4 space-y-6">
                            {currentProduct ? (
                                <Card key={currentProduct.id} className="border-2 border-primary/20 shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                                    <div className="bg-primary/5 p-4 border-b flex justify-between items-center">
                                        <Badge variant="outline" className="bg-background">Artículo {currentStep + 1} de {products.length}</Badge>
                                        {auditedIds.includes(currentProduct.id) && <Badge className="bg-green-600">Revisado Localmente</Badge>}
                                    </div>
                                    <CardContent className="p-8 space-y-6">
                                        <div className="text-center space-y-3">
                                            <h3 className="text-3xl font-bold tracking-tight">{currentProduct.name}</h3>
                                            <div className="flex flex-col items-center gap-2">
                                                <p className="text-muted-foreground uppercase text-xs font-bold tracking-widest">{currentProduct.inventoryLoteName}</p>
                                                <div className="flex flex-wrap justify-center gap-1">
                                                    {currentProduct.barcodes?.map(bc => (
                                                        <Badge key={bc} variant="outline" className="text-[10px] gap-1"><Barcode className="h-3 w-3" /> {bc}</Badge>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-8 py-6">
                                            <div className="text-center p-4 bg-muted rounded-xl">
                                                <p className="text-xs font-bold text-muted-foreground uppercase mb-1">Stock en Sistema</p>
                                                <p className="text-4xl font-mono font-bold">{currentProduct.stockQuantity}</p>
                                            </div>
                                            <div className="text-center p-4 bg-primary/10 border border-primary/20 rounded-xl">
                                                <p className="text-xs font-bold text-primary uppercase mb-1">Conteo Físico</p>
                                                <FormField
                                                    control={form.control}
                                                    name={`counts.${currentProduct.id}`}
                                                    render={({ field }) => (
                                                        <FormControl>
                                                            <Input 
                                                                type="number" 
                                                                className="h-12 text-3xl text-center font-bold bg-background border-primary/30" 
                                                                {...field}
                                                                autoFocus
                                                                onChange={(e) => {
                                                                    field.onChange(e);
                                                                    markAsAudited(currentProduct.id);
                                                                }}
                                                            />
                                                        </FormControl>
                                                    )}
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold uppercase tracking-widest flex items-center gap-2">
                                                <MessageSquare className="h-3 w-3" /> Notas de este artículo
                                            </Label>
                                            <FormField
                                                control={form.control}
                                                name={`itemNotes.${currentProduct.id}`}
                                                render={({ field }) => (
                                                    <FormControl>
                                                        <Input 
                                                            placeholder="Ej: Solo quedan muestras, producto vencido..." 
                                                            className="text-sm italic"
                                                            {...field}
                                                            onChange={(e) => {
                                                                field.onChange(e);
                                                                markAsAudited(currentProduct.id);
                                                            }}
                                                        />
                                                    </FormControl>
                                                )}
                                            />
                                        </div>

                                        {watchedCounts[currentProduct.id] !== undefined && Number(watchedCounts[currentProduct.id] || 0) !== currentProduct.stockQuantity && (
                                            <Alert variant="destructive" className="bg-destructive/5 text-destructive border-destructive/20">
                                                <AlertTriangle className="h-4 w-4" />
                                                <AlertTitle className="text-xs font-bold">DISCREPANCIA DETECTADA</AlertTitle>
                                                <AlertDescription className="text-[11px]">
                                                    Hay una diferencia de {Number(watchedCounts[currentProduct.id] || 0) - currentProduct.stockQuantity} unidades.
                                                </AlertDescription>
                                            </Alert>
                                        )}
                                    </CardContent>
                                    <CardFooter className="bg-muted/30 p-4 flex justify-between">
                                        <Button type="button" variant="outline" onClick={prevStep} disabled={currentStep === 0}>
                                            <ChevronLeft className="mr-2 h-4 w-4" /> Anterior
                                        </Button>
                                        <Button type="button" onClick={nextStep} disabled={currentStep === products.length - 1 && auditedIds.includes(currentProduct.id)}>
                                            {currentStep === products.length - 1 ? 'Llegar al final' : 'Siguiente'} <ChevronRight className="ml-2 h-4 w-4" />
                                        </Button>
                                    </CardFooter>
                                </Card>
                            ) : (
                                <div className="text-center py-10">
                                    <CheckCircle2 className="h-16 w-16 text-green-600 mx-auto mb-4" />
                                    <h3 className="text-2xl font-bold">¡Conteo completado!</h3>
                                    <p className="text-muted-foreground">Revise sus notas y finalice la auditoría abajo.</p>
                                </div>
                            )}
                        </div>
                    )}
                    
                    <div className="max-w-2xl mx-auto pt-6 border-t space-y-4">
                        <FormField
                            control={form.control}
                            name="notes"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="font-bold">Observaciones Generales de la Auditoría</FormLabel>
                                    <FormControl>
                                        <Textarea 
                                            placeholder="Ej: Se detectaron mermas por daño en estantería C..." 
                                            {...field} 
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>
                </form>
            </Form>
        </div>

        {/* Footer - Fixed */}
        <div className="flex-none p-6 border-t bg-muted/30 flex items-center justify-between">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cerrar sin guardar</Button>
            <div className="flex gap-2">
                <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => handleSave('draft')} 
                    disabled={isSubmitting || auditedIds.length === 0}
                    className="gap-2"
                >
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Guardar Borrador
                </Button>
                <Button 
                    type="button"
                    onClick={() => handleSave('completed')} 
                    disabled={isSubmitting || auditedIds.length < products.length}
                    className="gap-2 shadow-lg"
                >
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Finalizar Auditoría
                </Button>
            </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
