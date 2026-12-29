'use client';

import { useState, useMemo } from 'react';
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
  DialogTrigger,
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
import { PackageSearch, Loader2, History } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc } from 'firebase/firestore';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { MissingProductRequest } from '@/lib/types';

const formSchema = z.object({
  productName: z.string().min(2, 'El nombre del producto debe tener al menos 2 caracteres.'),
});

export function MissingProductDialog() {
  const [open, setOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();

  // Fetch unique missing products from history to use as suggestions
  const historyQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'missing_product_requests') : null), [firestore]);
  const { data: history } = useCollection<MissingProductRequest>(historyQuery);

  const suggestions = useMemo(() => {
    if (!history) return [];
    // Get unique sorted names
    return Array.from(new Set(history.map(h => h.productName.trim()))).sort();
  }, [history]);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      productName: '',
    },
  });

  const productName = form.watch('productName');
  const filteredSuggestions = useMemo(() => {
    if (!productName) return suggestions;
    return suggestions.filter(s => s.toLowerCase().includes(productName.toLowerCase()));
  }, [suggestions, productName]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId) return;

    try {
      const missingProductsCollection = collection(firestore, 'missing_product_requests');
      await addDoc(missingProductsCollection, {
        productName: values.productName.trim(),
        requestedAt: new Date().toISOString(),
        branchId: activeBranchId,
        requestedBy: currentUserProfile.id,
        requestedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      toast({
        title: 'Producto Registrado',
        description: `Se ha anotado que un cliente buscó "${values.productName}".`,
      });
      
      setOpen(false);
      form.reset();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar',
        description: error.message || 'No se pudo guardar el registro.',
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 text-amber-600 border-amber-200 hover:bg-amber-50">
          <PackageSearch className="h-4 w-4" />
          ¿Falta un producto?
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Registrar Producto Faltante</DialogTitle>
              <DialogDescription>
                Escriba el nombre del producto que el cliente buscó. Puede escribir libremente o seleccionar una sugerencia.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 relative">
              <FormField
                control={form.control}
                name="productName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre del Producto</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input 
                          {...field} 
                          placeholder="Ej: Carrito de juguete..." 
                          autoComplete="off"
                          onFocus={() => setShowSuggestions(true)}
                          onBlur={() => {
                            // Delay hiding so clicking a suggestion works
                            setTimeout(() => setShowSuggestions(false), 200);
                          }}
                        />
                        {showSuggestions && filteredSuggestions.length > 0 && (
                          <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg overflow-hidden">
                            <ScrollArea className="max-h-40">
                              <div className="p-1">
                                {filteredSuggestions.map((suggestion) => (
                                  <div
                                    key={suggestion}
                                    className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-accent rounded-sm"
                                    onMouseDown={(e) => {
                                      // onMouseDown fires before onBlur
                                      e.preventDefault();
                                      field.onChange(suggestion);
                                      setShowSuggestions(false);
                                    }}
                                  >
                                    <History className="h-3 w-3 opacity-50" />
                                    {suggestion}
                                  </div>
                                ))}
                              </div>
                            </ScrollArea>
                          </div>
                        )}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting} className="w-full">
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Petición
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
