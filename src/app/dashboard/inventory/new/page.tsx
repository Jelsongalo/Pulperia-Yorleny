'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, writeBatch, doc, getDocs, query, where, limit } from 'firebase/firestore';
import type { InventoryLote, ProductCategory, ProductItem } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';

import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Trash2, ArrowLeft, PlusCircle, Loader2, AlertCircle, Eraser, Plus, XCircle, BoxSelect, Tag, Search, TrendingUp } from 'lucide-react';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { generateBarcode } from '@/lib/barcode-generator';
import { Badge } from '@/components/ui/badge';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// General categories list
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

const productSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.'),
  barcodes: z.array(z.string()).min(1, 'Al menos un código es requerido.'),
  isBarcodeGenerated: z.boolean().default(false),
  stockQuantity: z.coerce.number().min(1, 'La cantidad debe ser al menos 1.'),
  price: z.coerce.number().min(0, 'El precio debe ser positivo.'),
  costPrice: z.coerce.number().min(0, 'El precio de costo debe ser positivo.').default(0),
  maxDiscountPercentage: z.coerce.number().min(0).max(100).default(0),
  categoryName: z.string().min(1, 'La categoría es requerida.'),
  size: z.string().optional().default(''),
  color: z.string().optional().default(''),
  material: z.string().optional().default(''),
  isSet: z.boolean().default(false),
  unitsPerSet: z.coerce.number().min(1).default(1),
  setPrice: z.coerce.number().min(0).optional().default(0),
  unitPrice: z.coerce.number().min(0).optional().default(0),
  // Wholesale
  hasWholesale: z.boolean().default(false),
  wholesalePrice: z.coerce.number().min(0).optional().default(0),
  wholesaleMinQuantity: z.coerce.number().default(4),
});

const loteSchema = z.object({
  loteName: z.string().min(1, 'El nombre del lote es requerido.'),
  products: z.array(productSchema).min(1, 'Debe agregar al menos un producto.'),
});

const NewProductForm = ({ onAddProduct, existingBarcodesInForm }: { onAddProduct: (product: z.infer<typeof productSchema>) => void, existingBarcodesInForm: string[] }) => {
    const { toast } = useToast();
    const firestore = useFirestore();

    const [name, setName] = useState('');
    const [barcodes, setBarcodes] = useState<string[]>(['']);
    const [categoryName, setCategoryName] = useState('');
    const [stockQuantity, setStockQuantity] = useState(1);
    const [price, setPrice] = useState(0);
    const [costPrice, setCostPrice] = useState(0);
    const [maxDiscountPercentage, setMaxDiscountPercentage] = useState(0);
    
    const [isSet, setIsSet] = useState(false);
    const [unitsPerSet, setUnitsPerSet] = useState(1);
    const [priceForSet, setPriceForSet] = useState(0);
    const [pricePerUnit, setPricePerUnit] = useState(0);
    const [isLookingUp, setIsLookingUp] = useState(false);

    // Wholesale state
    const [hasWholesale, setHasWholesale] = useState(false);
    const [wholesalePrice, setWholesalePrice] = useState(0);

    const handleAddBarcodeField = () => setBarcodes([...barcodes, '']);
    const handleUpdateBarcode = (index: number, val: string) => {
        const newBarcodes = [...barcodes];
        newBarcodes[index] = val;
        setBarcodes(newBarcodes);
    };
    const handleRemoveBarcodeField = (index: number) => {
        if (barcodes.length > 1) {
            setBarcodes(barcodes.filter((_, i) => i !== index));
        }
    };

    const handleLookupBarcode = async () => {
        const barcodeToSearch = barcodes[0]?.trim();
        if (!barcodeToSearch) {
            toast({ variant: 'destructive', title: 'Código vacío', description: 'Ingrese un código de barras para buscar.' });
            return;
        }

        if (!firestore) return;

        setIsLookingUp(true);
        try {
            const q = query(
                collection(firestore, 'product_items'), 
                where('barcodes', 'array-contains', barcodeToSearch),
                limit(1)
            );
            const snap = await getDocs(q);

            if (snap.empty) {
                toast({ variant: 'destructive', title: 'Producto no encontrado', description: 'Este código no existe en registros anteriores.' });
            } else {
                const prevProduct = snap.docs[0].data() as ProductItem;
                
                // For category, we try to match by name with our general list or keep empty
                const catsQuery = await getDocs(collection(firestore, 'product_categories'));
                const catDoc = catsQuery.docs.find(d => d.id === prevProduct.productCategoryId);
                const prevCatName = catDoc?.data()?.name || '';
                
                setName(prevProduct.name);
                setCategoryName(GENERAL_CATEGORIES.includes(prevCatName) ? prevCatName : '');
                setPrice(prevProduct.price);
                setCostPrice(prevProduct.costPrice || 0);
                setMaxDiscountPercentage(prevProduct.maxDiscountPercentage || 0);
                setIsSet(!!prevProduct.isSet);
                setUnitsPerSet(prevProduct.unitsPerSet || 1);
                setPriceForSet(prevProduct.setPrice || 0);
                setPricePerUnit(prevProduct.unitPrice || 0);
                setHasWholesale(!!prevProduct.hasWholesale);
                setWholesalePrice(prevProduct.wholesalePrice || 0);
                
                if (prevProduct.barcodes && prevProduct.barcodes.length > 0) {
                    setBarcodes(prevProduct.barcodes);
                }

                toast({ title: 'Datos Recuperados', description: `Se cargaron las especificaciones de: ${prevProduct.name}` });
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error en búsqueda', description: error.message });
        } finally {
            setIsLookingUp(false);
        }
    };

    const handleAdd = () => {
        if (!name.trim()) {
            toast({ variant: 'destructive', title: 'Falta información', description: 'Por favor ingrese el nombre del producto.' });
            return;
        }
        if (!categoryName) {
            toast({ variant: 'destructive', title: 'Categoría requerida', description: 'Por favor seleccione una categoría de la lista.' });
            return;
        }

        const cleanBarcodes = barcodes.map(b => b.trim()).filter(b => b !== '');
        const isBarcodeGenerated = cleanBarcodes.length === 0;
        const finalBarcodes = isBarcodeGenerated ? [generateBarcode()] : cleanBarcodes;

        const duplicateInForm = finalBarcodes.find(b => existingBarcodesInForm.includes(b));
        if (duplicateInForm) {
            toast({ variant: 'destructive', title: 'Código duplicado', description: `El código ${duplicateInForm} ya está en la lista de este lote.` });
            return;
        }

        const finalPrice = isSet ? priceForSet : price;

        const newProduct = {
          name, 
          barcodes: finalBarcodes, 
          isBarcodeGenerated,
          stockQuantity, 
          price: finalPrice,
          costPrice,
          maxDiscountPercentage, 
          categoryName, 
          size: '',
          color: '',
          material: '',
          isSet,
          unitsPerSet,
          setPrice: isSet ? priceForSet : 0,
          unitPrice: isSet ? pricePerUnit : 0,
          hasWholesale,
          wholesalePrice: hasWholesale ? wholesalePrice : 0,
          wholesaleMinQuantity: 4
        };

        const result = productSchema.safeParse(newProduct);
        
        if (!result.success) {
            const firstError = result.error.errors[0].message;
            toast({ variant: 'destructive', title: 'Error en datos', description: firstError });
            return;
        }
        
        onAddProduct(result.data);
        
        // Reset form
        setName('');
        setBarcodes(['']);
        setCategoryName('');
        setStockQuantity(1);
        setPrice(0);
        setCostPrice(0);
        setMaxDiscountPercentage(0);
        setIsSet(false);
        setUnitsPerSet(1);
        setPriceForSet(0);
        setPricePerUnit(0);
        setHasWholesale(false);
        setWholesalePrice(0);
    }

    return (
      <Card>
        <CardHeader>
          <CardTitle>Añadir Artículo al Lote</CardTitle>
          <CardDescription>Defina los datos básicos o busque por código para reingresos.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-3 space-y-2">
                <Label>Códigos de Barras (Escriba y toque la lupa para auto-completar reingresos)</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {barcodes.map((bc, idx) => (
                        <div key={idx} className="flex gap-1">
                            <Input 
                                value={bc} 
                                onChange={e => handleUpdateBarcode(idx, e.target.value)} 
                                placeholder={`Código ${idx + 1}`} 
                                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), idx === 0 && handleLookupBarcode())}
                            />
                            {idx === 0 && (
                                <Button 
                                    variant="outline" 
                                    size="icon" 
                                    type="button" 
                                    onClick={handleLookupBarcode} 
                                    disabled={isLookingUp}
                                    title="Buscar producto anterior"
                                >
                                    {isLookingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                                </Button>
                            )}
                            {barcodes.length > 1 && (
                                <Button variant="ghost" size="icon" type="button" onClick={() => handleRemoveBarcodeField(idx)}>
                                    <XCircle className="h-4 w-4 text-destructive" />
                                </Button>
                            )}
                        </div>
                    ))}
                    <Button variant="outline" size="sm" type="button" onClick={handleAddBarcodeField} className="border-dashed">
                        <Plus className="h-4 w-4 mr-1" /> Otro Código
                    </Button>
                </div>
            </div>

            <FormItem className="lg:col-span-2">
              <Label>Nombre del Artículo *</Label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Reloj de Lujo" />
            </FormItem>
            
            <FormItem>
              <Label>Categoría *</Label>
              <Select value={categoryName} onValueChange={setCategoryName}>
                  <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleccione Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                      {GENERAL_CATEGORIES.map(cat => (
                          <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                  </SelectContent>
              </Select>
            </FormItem>

            <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center space-x-2 bg-muted/30 p-3 rounded-md border border-dashed">
                    <Checkbox id="isSet" checked={isSet} onCheckedChange={(v) => setIsSet(v as boolean)} />
                    <Label htmlFor="isSet" className="text-sm font-medium cursor-pointer flex items-center gap-2">
                        <BoxSelect className="h-4 w-4" /> ¿Es un Set / Paquete?
                    </Label>
                </div>
                <div className="flex items-center space-x-2 bg-primary/5 p-3 rounded-md border border-dashed border-primary/20">
                    <Checkbox id="hasWholesale" checked={hasWholesale} onCheckedChange={(v) => setHasWholesale(v as boolean)} />
                    <Label htmlFor="hasWholesale" className="text-sm font-medium cursor-pointer flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-primary" /> ¿Opción Mayorista? (4+ unidades)
                    </Label>
                </div>
            </div>

            {isSet ? (
                <>
                    <FormItem><Label>Cantidad de Sets *</Label><Input type="number" value={stockQuantity} onChange={e => setStockQuantity(Number(e.target.value))} /></FormItem>
                    <FormItem><Label>Unidades por Set *</Label><Input type="number" value={unitsPerSet} onChange={e => setUnitsPerSet(Number(e.target.value))} /></FormItem>
                    <div className="flex items-end pb-2"><Badge variant="outline" className="h-10 px-4">Total Unidades: {stockQuantity * unitsPerSet}</Badge></div>
                    <FormItem><Label>Precio Set (L) *</Label><Input type="number" value={priceForSet} onChange={e => setPriceForSet(Number(e.target.value))} /></FormItem>
                    <FormItem><Label>Precio x Unidad (L) *</Label><Input type="number" value={pricePerUnit} onChange={e => setPricePerUnit(Number(e.target.value))} /></FormItem>
                    <FormItem><Label>Costo Total (L) *</Label><Input type="number" value={costPrice} onChange={e => setCostPrice(Number(e.target.value))} /></FormItem>
                </>
            ) : (
                <>
                    <FormItem><Label>Cantidad *</Label><Input type="number" value={stockQuantity} onChange={e => setStockQuantity(Number(e.target.value))} /></FormItem>
                    <FormItem><Label>Precio Venta (L) *</Label><Input type="number" value={price} onChange={e => setPrice(Number(e.target.value))} /></FormItem>
                    <FormItem><Label>Precio Costo (L) *</Label><Input type="number" value={costPrice} onChange={e => setCostPrice(Number(e.target.value))} /></FormItem>
                </>
            )}

            {hasWholesale && (
                <FormItem className="bg-primary/5 p-3 rounded-md border border-primary/10">
                    <Label className="text-primary font-bold">Precio Mayorista (L) *</Label>
                    <Input type="number" step="0.01" value={wholesalePrice} onChange={e => setWholesalePrice(Number(e.target.value))} className="border-primary/20 focus:ring-primary" />
                    <p className="text-[10px] text-muted-foreground mt-1">Se aplicará automáticamente al vender 4 unidades o más.</p>
                </FormItem>
            )}

            <FormItem>
              <Label>Descuento Máx. (%)</Label>
              <Input type="number" value={maxDiscountPercentage} onChange={e => setMaxDiscountPercentage(Number(e.target.value))} />
            </FormItem>
        </CardContent>
        <CardFooter>
            <Button onClick={handleAdd} type="button" className="w-full sm:w-auto"><PlusCircle className="mr-2 h-4 w-4" />Añadir a la lista</Button>
        </CardFooter>
      </Card>
    );
};


export default function NewInventoryLotePage() {
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();

  const DRAFT_KEY = currentUserProfile ? `galos_lote_draft_${currentUserProfile.id}` : null;

  const form = useForm<z.infer<typeof loteSchema>>({
    resolver: zodResolver(loteSchema),
    defaultValues: {
      loteName: '',
      products: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "products",
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && DRAFT_KEY) {
      const savedDraft = localStorage.getItem(DRAFT_KEY);
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft);
          if (parsed && Array.isArray(parsed.products)) {
            form.reset(parsed);
          }
        } catch (e) {
          console.error("Error loading draft", e);
        }
      }
    }
  }, [DRAFT_KEY, form]);

  const watchedValues = form.watch();
  useEffect(() => {
    if (typeof window !== 'undefined' && DRAFT_KEY && !isSubmitting) {
      const hasContent = watchedValues.loteName || watchedValues.products.length > 0;
      if (hasContent) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(watchedValues));
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    }
  }, [watchedValues, DRAFT_KEY, isSubmitting]);

  const handleClearDraft = () => {
    form.reset({ loteName: '', products: [] });
    if (DRAFT_KEY) localStorage.removeItem(DRAFT_KEY);
    toast({ title: "Borrador eliminado", description: "El formulario se ha reiniciado." });
  };

  const existingBarcodesInForm = useMemo(() => {
      return form.watch('products').flatMap(p => p.barcodes || []);
  }, [form.watch('products')]);

  const onSubmit = async (data: z.infer<typeof loteSchema>) => {
    if (!activeBranchId) {
        toast({ 
            variant: 'destructive', 
            title: 'Sucursal no seleccionada', 
            description: 'Por favor seleccione una sucursal en el menú superior antes de guardar.' 
        });
        return;
    }

    if (!firestore || !currentUserProfile) {
        toast({ variant: 'destructive', title: 'Error', description: 'Falta información del usuario o conexión.' });
        return;
    }
    
    setIsSubmitting(true);
    setDuplicateError(null);

    try {
        const batch = writeBatch(firestore);
        const loteId = doc(collection(firestore, 'inventory_lotes')).id;

        let totalValueWithoutDiscount = 0;
        let totalValueWithDiscount = 0;
        let totalUnitsOverall = 0;
        
        const categoriesSnap = await getDocs(collection(firestore, 'product_categories'));
        const existingCategories = new Map(categoriesSnap.docs.map(doc => [doc.data().name.toLowerCase(), doc.id]));
        
        const now = new Date().toISOString();
        const createdBy = currentUserProfile.id;
        const createdByName = `${currentUserProfile.firstName} ${currentUserProfile.lastName}`;

        for (const product of data.products) {
            const unitsInThisProduct = product.isSet ? product.stockQuantity * (product.unitsPerSet || 1) : product.stockQuantity;
            totalUnitsOverall += unitsInThisProduct;

            totalValueWithoutDiscount += product.price * product.stockQuantity;
            totalValueWithDiscount += (product.price * (1 - ((product.maxDiscountPercentage || 0) / 100))) * product.stockQuantity;
            
            let categoryId = existingCategories.get(product.categoryName.toLowerCase());
            
            if (!categoryId) {
                const newCategoryRef = doc(collection(firestore, 'product_categories'));
                categoryId = newCategoryRef.id;
                batch.set(newCategoryRef, { id: categoryId, name: product.categoryName });
                existingCategories.set(product.categoryName.toLowerCase(), categoryId);
            }
            
            const initialPriceHistoryEntry = {
                price: product.price,
                updatedAt: now,
                updatedBy: createdBy,
                updatedByName: createdByName,
            };

            const productRef = doc(collection(firestore, 'product_items'));
            batch.set(productRef, {
                id: productRef.id,
                branchId: activeBranchId,
                name: product.name,
                barcodes: product.barcodes,
                isBarcodeGenerated: product.isBarcodeGenerated,
                stockQuantity: unitsInThisProduct,
                price: product.price,
                priceHistory: [initialPriceHistoryEntry],
                costPrice: product.costPrice || 0,
                productCategoryId: categoryId,
                maxDiscountPercentage: product.maxDiscountPercentage || 0,
                inventoryLoteId: loteId,
                inventoryLoteName: data.loteName,
                createdAt: now,
                createdBy: createdBy,
                createdByName: createdByName,
                isSet: product.isSet || false,
                unitsPerSet: product.unitsPerSet || 1,
                setPrice: product.setPrice || 0,
                unitPrice: product.unitPrice || 0,
                // Wholesale
                hasWholesale: product.hasWholesale,
                wholesalePrice: product.wholesalePrice,
                wholesaleMinQuantity: product.wholesaleMinQuantity,
            });
        }
        
        const loteRef = doc(firestore, 'inventory_lotes', loteId);
        batch.set(loteRef, {
            id: loteId,
            branchId: activeBranchId,
            name: data.loteName,
            registrationDate: now,
            totalItems: totalUnitsOverall,
            totalValueWithoutDiscount,
            totalValueWithDiscount,
            createdBy: createdBy,
            createdByName: createdByName,
        });

        await batch.commit();

        if (DRAFT_KEY) localStorage.removeItem(DRAFT_KEY);

        toast({ title: "Lote Guardado", description: "El lote y sus productos han sido registrados exitosamente." });
        router.push('/dashboard/inventory');

    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error al guardar', description: error.message });
    } finally {
        setIsSubmitting(false);
    }
  };

  const onInvalid = (errors: any) => {
      if (errors.loteName) {
          toast({ variant: 'destructive', title: 'Nombre del lote requerido', description: 'Por favor asigne un nombre al lote.' });
      } else if (errors.products) {
          toast({ variant: 'destructive', title: 'Lista vacía o inválida', description: 'Debe agregar al menos un producto válido a la lista.' });
      } else {
          toast({ variant: 'destructive', title: 'Error en el formulario', description: 'Verifique que todos los productos agregados tengan sus campos completos.' });
      }
  };

  const totals = useMemo(() => {
    const products = form.watch('products') || [];
    const totalItems = products.reduce((sum, p) => sum + (p.isSet ? p.stockQuantity * (p.unitsPerSet || 1) : p.stockQuantity || 0), 0);
    const totalValueWithoutDiscount = products.reduce((sum, p) => sum + (p.price || 0) * (p.stockQuantity || 0), 0);
    const totalValueWithDiscount = products.reduce((sum, p) => sum + ((p.price || 0) * (1 - ((p.maxDiscountPercentage || 0) / 100))) * (p.stockQuantity || 0), 0);
    return { totalItems, totalValueWithoutDiscount, totalValueWithDiscount };
  }, [form.watch('products')]);

  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className='flex items-center gap-4'>
                <Button asChild variant="outline" size="icon" type="button" onClick={() => router.back()}><ArrowLeft /></Button>
                <div>
                    <h1 className="text-2xl font-bold font-headline tracking-tight">Nuevo Lote de Inventario</h1>
                    <p className="text-muted-foreground text-sm">Registro masivo de entrada de mercancía.</p>
                </div>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
                <Button type="button" variant="outline" onClick={handleClearDraft} className="flex-1 sm:flex-none">
                    <Eraser className="h-4 w-4 mr-2" /> Limpiar
                </Button>
                <Button type="submit" disabled={isSubmitting} className="flex-1 sm:flex-none">
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar Lote
                </Button>
            </div>
        </div>

        {!activeBranchId && (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Sucursal no detectada</AlertTitle>
                <AlertDescription>No tiene una sucursal activa. Seleccione una en el menú de la parte superior antes de guardar su inventario.</AlertDescription>
            </Alert>
        )}

        {duplicateError && (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Error de Unicidad</AlertTitle>
                <AlertDescription>{duplicateError}</AlertDescription>
            </Alert>
        )}

        <FormField
            control={form.control}
            name="loteName"
            render={({ field }) => (
                <FormItem>
                    <Label>Nombre Identificativo del Lote *</Label>
                    <FormControl>
                        <Input placeholder="Ej: Mercancía Julio 2024" {...field} />
                    </FormControl>
                    <FormMessage />
                </FormItem>
            )}
        />
        
        <NewProductForm onAddProduct={(p) => append(p)} existingBarcodesInForm={existingBarcodesInForm} />

        <Card>
            <CardHeader>
                <CardTitle>Artículos a Cargar</CardTitle>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader><TableRow><TableHead>Artículo</TableHead><TableHead>Código(s)</TableHead><TableHead>Modo</TableHead><TableHead>Cant.</TableHead><TableHead>Mayorista</TableHead><TableHead>Venta</TableHead><TableHead>Subtotal</TableHead><TableHead></TableHead></TableRow></TableHeader>
                    <TableBody>
                        {fields.length > 0 ? fields.map((field, index) => {
                            const totalUnits = field.isSet ? Number(field.stockQuantity) * (Number(field.unitsPerSet) || 1) : Number(field.stockQuantity);
                            return (
                            <TableRow key={field.id}>
                                <TableCell className="font-medium">{field.name}</TableCell>
                                <TableCell>
                                    <div className="flex flex-wrap gap-1">
                                        {field.barcodes.map((bc, bIdx) => (<Badge key={bIdx} variant="outline" className="text-[10px]">{bc}</Badge>))}
                                    </div>
                                </TableCell>
                                <TableCell>{field.isSet ? <Badge className="bg-primary">Set ({field.unitsPerSet})</Badge> : <Badge variant="outline">Unidad</Badge>}</TableCell>
                                <TableCell>{totalUnits}</TableCell>
                                <TableCell>{field.hasWholesale ? <span className='text-xs font-bold text-primary'>L {field.wholesalePrice?.toFixed(2)}</span> : <span className='text-xs text-muted-foreground'>N/A</span>}</TableCell>
                                <TableCell>{formatCurrency(field.price)}</TableCell>
                                <TableCell>{formatCurrency(field.price * Number(field.stockQuantity))}</TableCell>
                                <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                            </TableRow>
                        )}) : (
                            <TableRow><TableCell colSpan={8} className="text-center h-24 text-muted-foreground">La lista está vacía. Añada productos arriba.</TableCell></TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
            {fields.length > 0 && (
                 <CardFooter className="flex flex-col sm:flex-row justify-end items-end sm:items-center space-y-4 sm:space-y-0 sm:space-x-8 bg-muted/50 p-4 rounded-b-lg">
                    <div className='text-right'><p className='text-xs text-muted-foreground'>Unidades Totales</p><p className='font-bold text-lg'>{totals.totalItems}</p></div>
                    <div className='text-right'><p className='text-xs text-muted-foreground'>Valor del Lote</p><p className='font-bold text-lg'>{formatCurrency(totals.totalValueWithoutDiscount)}</p></div>
                    <div className='text-right'><p className='text-xs text-muted-foreground'>Ingreso Mín. Esperado</p><p className='font-bold text-lg text-green-600'>{formatCurrency(totals.totalValueWithDiscount)}</p></div>
                 </CardFooter>
            )}
        </Card>
      </form>
    </Form>
  );
}