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
import { Textarea } from '@/components/ui/textarea';
import { PlusCircle, Search, User, Briefcase, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc, doc, setDoc } from 'firebase/firestore';
import type { CompanyDebt, CustomerProfile, Supplier } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';

const formSchema = z.object({
  entityId: z.string().min(1, 'Debe seleccionar un acreedor.'),
  description: z.string().min(5, 'La descripción debe tener al menos 5 caracteres.'),
  totalAmount: z.coerce.number().positive('El monto debe ser positivo.'),
});

export function AddCompanyDebtDialog({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();

  // Fetch potential creditors
  const customersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'customer_profiles') : null), [firestore]);
  const suppliersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'suppliers') : null), [firestore]);
  
  const { data: customers } = useCollection<CustomerProfile>(customersQuery);
  const { data: suppliers } = useCollection<Supplier>(suppliersQuery);

  const entities = useMemo(() => {
    const list: { id: string; name: string; type: 'customer' | 'supplier' }[] = [];
    customers?.filter(c => !c.isDeleted).forEach(c => list.push({ id: c.id, name: c.fullName, type: 'customer' }));
    suppliers?.forEach(s => list.push({ id: s.id, name: s.name, type: 'supplier' }));
    
    if (!searchTerm) return list;
    return list.filter(e => e.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [customers, suppliers, searchTerm]);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { entityId: '', description: '', totalAmount: undefined },
  });

  const selectedEntityId = form.watch('entityId');
  const selectedEntity = entities.find(e => e.id === selectedEntityId);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId || !selectedEntity) return;

    try {
      const debtRef = doc(collection(firestore, 'company_debts'));
      const newDebt: Omit<CompanyDebt, 'id'> = {
        branchId: activeBranchId,
        entityId: selectedEntity.id,
        entityType: selectedEntity.type,
        entityName: selectedEntity.name,
        description: values.description,
        totalAmount: values.totalAmount,
        remainingBalance: values.totalAmount,
        status: 'active',
        createdAt: new Date().toISOString(),
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        payments: [],
      };

      await setDoc(debtRef, { ...newDebt, id: debtRef.id });

      toast({ title: 'Deuda Registrada', description: `Se ha registrado una deuda con ${selectedEntity.name} por L ${values.totalAmount.toFixed(2)}.` });
      setOpen(false);
      form.reset();
      setSearchTerm('');
      onSuccess();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2">
          <PlusCircle className="h-4 w-4" /> Nueva Deuda
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Registrar Nueva Cuenta por Pagar</DialogTitle>
              <DialogDescription>Seleccione a quién se le debe dinero y el monto total inicial.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
                <FormItem>
                    <FormLabel>Acreedor (Cliente o Proveedor)</FormLabel>
                    <div className="relative">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input 
                            placeholder="Buscar por nombre..." 
                            className="pl-8 mb-2" 
                            value={searchTerm} 
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <ScrollArea className="h-40 w-full rounded-md border p-2">
                        <div className="space-y-1">
                            {entities.map(entity => (
                                <div 
                                    key={entity.id}
                                    className={`flex items-center justify-between p-2 rounded-md cursor-pointer transition-colors hover:bg-muted ${selectedEntityId === entity.id ? 'bg-primary/10 border border-primary/20' : ''}`}
                                    onClick={() => form.setValue('entityId', entity.id)}
                                >
                                    <div className="flex items-center gap-2">
                                        {entity.type === 'customer' ? <User className="h-3 w-3 text-blue-500" /> : <Briefcase className="h-3 w-3 text-amber-500" />}
                                        <span className="text-sm font-medium">{entity.name}</span>
                                    </div>
                                    <Badge variant="outline" className="text-[9px] uppercase tracking-tighter">
                                        {entity.type === 'customer' ? 'Cliente' : 'Proveedor'}
                                    </Badge>
                                </div>
                            ))}
                            {entities.length === 0 && <p className="text-center text-xs text-muted-foreground py-10">No se encontraron resultados.</p>}
                        </div>
                    </ScrollArea>
                    {form.formState.errors.entityId && <p className="text-xs text-destructive mt-1">{form.formState.errors.entityId.message}</p>}
                </FormItem>

                {selectedEntity && (
                    <div className="bg-muted/50 p-2 rounded text-xs">
                        Seleccionado: <span className="font-bold text-primary">{selectedEntity.name}</span>
                    </div>
                )}

                <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Motivo de la Deuda</FormLabel>
                            <FormControl><Textarea placeholder="Ej: Compra de mercancia al crédito, Préstamo de efectivo..." {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="totalAmount"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Monto Total (L)</FormLabel>
                            <FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />
            </div>

            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting} className="w-full">
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Registrar Compromiso
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
