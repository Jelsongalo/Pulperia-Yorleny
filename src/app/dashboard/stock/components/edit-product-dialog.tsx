'use client';

import { useEffect, useState } from 'react';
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
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { doc, updateDoc, arrayUnion, writeBatch, collection, query, where, getDocs } from 'firebase/firestore';
import type { ProductItem, ProductCategory } from '@/lib/types';
import { useCurrentDashboardUser } from '../../layout';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Plus, XCircle, BoxSelect, Info, TrendingUp, Loader2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const GENERAL_CATEGORIES = [
  "Hogar y Cocina",
  "Moda y Accesorios",
  "Tecnología y Herramientas",
  "Belleza y Cuidado Personal",
  "Juguetes y Entretenimiento",
  "Papelería y Oficina",
  "Abarrotería y Comestibles",
  "Otros Artículos"
];

interface EditProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productGroup: ProductItem[] | null;
  onSuccess?: () => void;
}

const formSchema = z.object({
  price: z.coerce.number().min(0, 'El precio no puede ser negativo.'),
  costPrice: z.coerce.number().min(0, 'El precio de costo no puede ser negativo.'),
  stockQuantity: z.coerce.number().min(0, 'La cantidad no puede ser negativa.'),
  maxDiscountPercentage: z.coerce.number().min(0, 'El descuento no puede ser negativo.').max(100, 'El descuento no puede ser mayor a 100.'),
  barcodes: z.array(z.string()).min(1, 'Debe tener al menos un código de barras.'),
  categoryName: z.string().min(1, 'La categoría es requerida.'),
  // Set selling fields
  isSet: z.boolean().default(false),
  unitsPerSet: z.coerce.number().min(1, 'Debe haber al menos 1 unidad por set.'),
  setPrice: z.coerce.number().min(0).optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  // Wholesale
  hasWholesale: z.boolean().default(false),
  wholesalePrice: z.coerce.number().min(0).optional(),
});

export function EditProductDialog({ open, onOpenChange, productGroup, onSuccess }: EditProductDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile, isOwner, isManager } = useCurrentDashboardUser();
  const [newBarcode, setNewBarcode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const product = productGroup ? productGroup[0] : null;

  const categoriesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'product_categories') : null), [firestore]);
  const { data: dbCategories } = useCollection<ProductCategory>(categoriesQuery);

  const canEdit = isOwner || isManager;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
        price: 0,
        costPrice: 0,
        stockQuantity: 0,
        maxDiscountPercentage: 0,
        barcodes: [],
        categoryName: '',
        isSet: false,
        unitsPerSet: 1,
        setPrice: 0,
        unitPrice: 0,
        hasWholesale: false,
        wholesalePrice: 0,
    }
  });

  useEffect(() => {
    if (product && dbCategories) {
      const currentCat = dbCategories.find(c => c.id === product.productCategoryId);
      const catName = currentCat?.name || '';

      form.reset({
        price: product.price || 0,
        costPrice: product.costPrice || 0,
        stockQuantity: product.stockQuantity || 0,
        maxDiscountPercentage: product.maxDiscountPercentage || 0,
        barcodes: product.barcodes || [],
        categoryName: GENERAL_CATEGORIES.includes(catName) ? catName : 'Otros Artículos',
        isSet: !!product.isSet,
        unitsPerSet: product.unitsPerSet || 1,
        setPrice: product.setPrice || 0,
        unitPrice: product.unitPrice || 0,
        hasWholesale: !!product.hasWholesale,
        wholesalePrice: product.wholesalePrice || 0,
      });
    }
  }, [product, dbCategories, form]);

  const currentBarcodes = form.watch('barcodes') || [];
  const isSetEnabled = form.watch('isSet');
  const isWholesaleEnabled = form.watch('hasWholesale');

  const handleAddBarcode = () => {
    const val = newBarcode.trim();
    if (!val) return;
    if (currentBarcodes.includes(val)) {
        toast({ variant: 'destructive', title: 'Código duplicado', description: 'Este código ya está en la lista de este producto.' });
        return;
    }
    form.setValue('barcodes', [...currentBarcodes, val]);
    setNewBarcode('');
  };

  const handleRemoveBarcode = (code: string) => {
    if (currentBarcodes.length > 1) {
        form.setValue('barcodes', currentBarcodes.filter(c => c !== code));
    } else {
        toast({ variant: 'destructive', title: 'Error', description: 'El producto debe tener al menos un código de barras.' });
    }
  };

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !product || !currentUserProfile || !canEdit) return;

    setIsSubmitting(true);
    try {
        const batch = writeBatch(firestore);
        const now = new Date().toISOString();
        const productRef = doc(firestore, 'product_items', product.id);

        // Find or create category ID
        let categoryId = product.productCategoryId;
        const catSnap = await getDocs(query(collection(firestore, 'product_categories'), where('name', '==', values.categoryName)));
        if (!catSnap.empty) {
            categoryId = catSnap.docs[0].id;
        } else {
            const newCatRef = doc(collection(firestore, 'product_categories'));
            categoryId = newCatRef.id;
            batch.set(newCatRef, { id: categoryId, name: values.categoryName });
        }
        
        const updateData: any = {
            stockQuantity: values.stockQuantity,
            costPrice: values.costPrice,
            productCategoryId: categoryId,
            maxDiscountPercentage: values.maxDiscountPercentage,
            barcodes: values.barcodes,
            isSet: values.isSet,
            unitsPerSet: values.unitsPerSet,
            setPrice: values.setPrice,
            unitPrice: values.unitPrice,
            hasWholesale: values.hasWholesale,
            wholesalePrice: values.hasWholesale ? values.wholesalePrice : 0,
            wholesaleMinQuantity: 4,
            updatedAt: now,
            updatedBy: currentUserProfile.id,
            updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        };
        
        if (values.price !== product.price) {
            updateData.price = values.price;
            updateData.priceHistory = arrayUnion({
                price: values.price,
                updatedAt: now,
                updatedBy: currentUserProfile.id,
                updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            });
        }

        batch.update(productRef, updateData);

        // Recalcular totales del lote si es necesario
        if (product.inventoryLoteId) {
            const productsQuery = query(
                collection(firestore, 'product_items'), 
                where('inventoryLoteId', '==', product.inventoryLoteId)
            );
            const productsSnap = await getDocs(productsQuery);
            
            let totalItems = 0;
            let totalValueWithoutDiscount = 0;
            let totalValueWithDiscount = 0;

            productsSnap.docs.forEach(pDoc => {
                const data = pDoc.data() as ProductItem;
                const isCurrent = pDoc.id === product.id;
                const stock = isCurrent ? values.stockQuantity : data.stockQuantity;
                const price = isCurrent ? values.price : data.price;
                const disc = isCurrent ? values.maxDiscountPercentage : (data.maxDiscountPercentage || 0);

                totalItems += stock;
                totalValueWithoutDiscount += (price * stock);
                totalValueWithDiscount += (price * (1 - (disc / 100)) * stock);
            });

            const loteRef = doc(firestore, 'inventory_lotes', product.inventoryLoteId);
            batch.update(loteRef, {
                totalItems,
                totalValueWithoutDiscount,
                totalValueWithDiscount,
                updatedAt: now,
            });
        }

        await batch.commit();

        toast({
            title: 'Producto actualizado',
            description: `Los datos de ${product.name} han sido actualizados y el lote recalculado.`,
        });
        onSuccess?.();
        onOpenChange(false);
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error al actualizar', description: error.message });
    } finally {
        setIsSubmitting(false);
    }
  }

  if (!product) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Detalles del Artículo</DialogTitle>
              <DialogDescription>
                {canEdit ? "Gestione los códigos de barras, precio, stock y configuración de venta." : "Historial de precios y códigos registrados."}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 max-h-[75vh] overflow-y-auto pr-2">
              <FormItem>
                  <FormLabel>Nombre del Producto</FormLabel>
                  <Input value={product.name} disabled />
              </FormItem>

              <FormField
                  control={form.control}
                  name="categoryName"
                  render={({ field }) => (
                  <FormItem>
                      <FormLabel>Categoría</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value} disabled={!canEdit}>
                          <FormControl>
                              <SelectTrigger><SelectValue placeholder="Seleccione categoría" /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                              {GENERAL_CATEGORIES.map(cat => (
                                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                              ))}
                          </SelectContent>
                      </Select>
                      <FormMessage />
                  </FormItem>
                  )}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center space-x-2 bg-muted/30 p-3 rounded-md border border-dashed">
                    <FormField
                        control={form.control}
                        name="isSet"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                <FormControl>
                                    <Checkbox 
                                        checked={field.value} 
                                        onCheckedChange={field.onChange} 
                                        disabled={!canEdit}
                                    />
                                </FormControl>
                                <div className="space-y-1 leading-none">
                                    <FormLabel className="cursor-pointer flex items-center gap-2">
                                        <BoxSelect className="h-4 w-4" />
                                        Venta como Set
                                    </FormLabel>
                                </div>
                            </FormItem>
                        )}
                    />
                </div>
                <div className="flex items-center space-x-2 bg-primary/5 p-3 rounded-md border border-dashed border-primary/20">
                    <FormField
                        control={form.control}
                        name="hasWholesale"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                <FormControl>
                                    <Checkbox 
                                        checked={field.value} 
                                        onCheckedChange={field.onChange} 
                                        disabled={!canEdit}
                                    />
                                </FormControl>
                                <div className="space-y-1 leading-none">
                                    <FormLabel className="cursor-pointer flex items-center gap-2">
                                        <TrendingUp className="h-4 w-4 text-primary" />
                                        Precio Mayorista
                                    </FormLabel>
                                </div>
                            </FormItem>
                        )}
                    />
                </div>
              </div>

              {(isSetEnabled || isWholesaleEnabled) && (
                  <Alert className="bg-primary/10 border-primary/20">
                      <Info className="h-4 w-4" />
                      <AlertDescription className="text-xs">
                          {isWholesaleEnabled && "El precio de mayorista se aplicará automáticamente al vender 4 unidades o más."}
                          {isWholesaleEnabled && isSetEnabled && " "}
                          {isSetEnabled && "La configuración de set permite vender el paquete completo o unidades sueltas."}
                      </AlertDescription>
                  </Alert>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                    control={form.control}
                    name="stockQuantity"
                    render={({ field }) => (
                    <FormItem>
                        <FormLabel className="font-bold text-primary">Cantidad en Stock</FormLabel>
                        <FormControl><Input type="number" {...field} disabled={!canEdit} className="border-primary/40 focus:ring-primary" /></FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="maxDiscountPercentage"
                    render={({ field }) => (
                    <FormItem>
                        <FormLabel>Desc. Máx (%)</FormLabel>
                        <FormControl><Input type="number" {...field} disabled={!canEdit} /></FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                    control={form.control}
                    name="price"
                    render={({ field }) => (
                    <FormItem>
                        <FormLabel>Precio Venta (L)</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} disabled={!canEdit} /></FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="costPrice"
                    render={({ field }) => (
                    <FormItem>
                        <FormLabel>Precio Costo (L)</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} disabled={!canEdit} /></FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
              </div>

              {isWholesaleEnabled && (
                <FormField
                    control={form.control}
                    name="wholesalePrice"
                    render={({ field }) => (
                    <FormItem className="bg-primary/5 p-3 rounded-md border border-primary/10">
                        <FormLabel className="text-primary font-bold">Precio Mayorista (L) para 4+ unidades</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} disabled={!canEdit} className="border-primary/20" /></FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
              )}

              {isSetEnabled && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t pt-4 mt-2">
                    <FormField
                        control={form.control}
                        name="unitsPerSet"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Unidades por Set</FormLabel>
                            <FormControl><Input type="number" {...field} disabled={!canEdit} /></FormControl>
                            <FormMessage />
                        </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="setPrice"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Precio Set (L)</FormLabel>
                            <FormControl><Input type="number" step="0.01" {...field} disabled={!canEdit} /></FormControl>
                        </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="unitPrice"
                        render={({ field }) => (
                        <FormItem>
                            <FormLabel>Precio Unidad (L)</FormLabel>
                            <FormControl><Input type="number" step="0.01" {...field} disabled={!canEdit} /></FormControl>
                        </FormItem>
                        )}
                    />
                  </div>
              )}

              <div className="space-y-2">
                <FormLabel>Lista de Códigos de Barras</FormLabel>
                <div className="flex flex-wrap gap-2 p-3 border rounded-md min-h-[50px] bg-muted/20">
                    {currentBarcodes?.map(bc => (
                        <Badge key={bc} variant="secondary" className="gap-1 pr-1">
                            {bc}
                            {canEdit && (
                                <XCircle 
                                    className="h-3 w-3 cursor-pointer opacity-60 hover:opacity-100" 
                                    onClick={() => handleRemoveBarcode(bc)} 
                                />
                            )}
                        </Badge>
                    ))}
                    {(!currentBarcodes || currentBarcodes.length === 0) && <span className="text-muted-foreground text-xs">Sin códigos.</span>}
                </div>
                {canEdit && (
                    <div className="flex gap-2">
                        <Input 
                            placeholder="Nuevo código..." 
                            value={newBarcode} 
                            onChange={e => setNewBarcode(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddBarcode())}
                        />
                        <Button type="button" variant="outline" size="icon" onClick={handleAddBarcode}>
                            <Plus className="h-4 w-4" />
                        </Button>
                    </div>
                )}
              </div>

              {product.priceHistory && product.priceHistory.length > 0 && (
                <div className="space-y-2">
                    <FormLabel>Historial de Precios</FormLabel>
                    <ScrollArea className="h-24 w-full rounded-md border">
                        <div className="p-3 space-y-3">
                            {[...product.priceHistory].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).map((entry, index) => (
                                <div key={index} className="text-xs">
                                    <div className="flex justify-between items-center">
                                        <span className="font-bold">L {entry.price.toFixed(2)}</span>
                                        <span className="text-muted-foreground">{new Date(entry.updatedAt).toLocaleDateString('es-HN')}</span>
                                    </div>
                                    <p className="text-muted-foreground">por {entry.updatedByName}</p>
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                </div>
              )}
               {productGroup && productGroup.length > 0 && (
                    <div className="space-y-2">
                        <FormLabel>Desglose de Stock por Lote</FormLabel>
                        <ScrollArea className="h-32 w-full rounded-md border">
                            <Table>
                                <TableHeader><TableRow><TableHead>Lote</TableHead><TableHead>Códigos</TableHead><TableHead className="text-right">Cantidad</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {productGroup.map(p => (
                                        <TableRow key={p.id}>
                                            <TableCell className="text-xs">{p.inventoryLoteName}</TableCell>
                                            <TableCell>
                                                <div className="flex flex-wrap gap-1 max-w-[150px]">
                                                    {p.barcodes?.map(bc => <Badge key={bc} variant="outline" className="text-[9px] px-1 py-0">{bc}</Badge>)}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right text-xs font-bold">{p.stockQuantity}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </div>
                )}
            </div>
            {canEdit && (
                <DialogFooter>
                <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Guardando...
                        </>
                    ) : 'Guardar Cambios'}
                </Button>
                </DialogFooter>
            )}
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}