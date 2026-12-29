
'use client';

import { useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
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
import { PlusCircle, Loader2, Trash2, MailPlus } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, addDoc } from 'firebase/firestore';
import { useCurrentDashboardUser } from '../../layout';

const formSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.'),
  phone: z.string().optional(),
  emails: z.array(z.string().email('Debe ser un correo válido.')).optional().default([]),
  website: z.string().optional(),
  whatsapp: z.string().optional(),
});

export function AddSupplierDialog({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      phone: '',
      emails: [''],
      website: '',
      whatsapp: '',
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "emails" as any,
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile) return;

    try {
      // Filter out empty emails if any
      const filteredEmails = values.emails?.filter(e => e.trim() !== '') || [];

      await addDoc(collection(firestore, 'suppliers'), {
        ...values,
        emails: filteredEmails,
        notes: [],
        createdAt: new Date().toISOString(),
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      toast({ title: 'Proveedor Agregado', description: `${values.name} ha sido guardado.` });
      setOpen(false);
      form.reset();
      onSuccess();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1">
          <PlusCircle className="h-3.5 w-3.5" />
          <span>Agregar Proveedor</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Nuevo Proveedor</DialogTitle>
              <DialogDescription>Ingrese los datos de contacto del proveedor.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-2">
              <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nombre del Negocio / Contacto</FormLabel><FormControl><Input placeholder="Ej: Distribuidora Central" {...field} /></FormControl><FormMessage /></FormItem>)} />
              
              <div className="space-y-2">
                <FormLabel>Correos Electrónicos</FormLabel>
                {fields.map((field, index) => (
                  <div key={field.id} className="flex gap-2 items-center">
                    <FormField
                      control={form.control}
                      name={`emails.${index}` as any}
                      render={({ field }) => (
                        <FormItem className="flex-1 space-y-0">
                          <FormControl><Input placeholder="sucursal@empresa.com" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {fields.length > 1 && (
                      <Button variant="ghost" size="icon" type="button" onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" size="sm" type="button" onClick={() => append('')} className="w-full mt-2 border-dashed">
                  <MailPlus className="h-4 w-4 mr-2" /> Añadir Correo
                </Button>
              </div>

              <FormField control={form.control} name="phone" render={({ field }) => (<FormItem><FormLabel>Teléfono para Llamadas</FormLabel><FormControl><Input placeholder="Ej: 9988-7766" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="whatsapp" render={({ field }) => (<FormItem><FormLabel>WhatsApp</FormLabel><FormControl><Input placeholder="Ej: 50499887766" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="website" render={({ field }) => (<FormItem><FormLabel>Sitio Web</FormLabel><FormControl><Input placeholder="https://www.ejemplo.com" {...field} /></FormControl><FormMessage /></FormItem>)} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Proveedor
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
