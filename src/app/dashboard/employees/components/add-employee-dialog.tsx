'use client';

import { useState } from 'react';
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
import { PlusCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAuth, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { initializeApp, getApps } from 'firebase/app';
import { firebaseConfig } from '@/firebase/config';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Branch } from '@/lib/types';
import { useBranch } from '../../layout';

const formSchema = z.object({
  firstName: z.string().min(1, 'El nombre es requerido.'),
  lastName: z.string().min(1, 'El apellido es requerido.'),
  identityNumber: z.string().min(1, 'La identidad es requerida.'),
  email: z.string().email('Debe ser un correo electrónico válido.'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
  phoneNumber: z.string().optional(),
  assignedBranchId: z.string().min(1, 'Debe asignar una sucursal.'),
});

const getSecondaryAuthApp = () => {
    const appName = 'secondary-auth';
    const existingApps = getApps();
    const foundApp = existingApps.find(app => app.name === appName);
    if (foundApp) {
        return foundApp;
    }
    return initializeApp(firebaseConfig, appName);
}

export function AddEmployeeDialog({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const auth = useAuth();
  const { branches, isBranchLoading } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      identityNumber: '',
      email: '',
      password: '',
      phoneNumber: '',
      assignedBranchId: '',
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !auth) {
      toast({
        variant: 'destructive',
        title: 'Error de Firebase',
        description: 'La base de datos o el servicio de autenticación no están disponibles.',
      });
      return;
    }
    
    try {
      const tempApp = getSecondaryAuthApp();
      const tempAuth = getAuth(tempApp);
      
      const userCredential = await createUserWithEmailAndPassword(tempAuth, values.email, values.password);
      const user = userCredential.user;

      const role = 'Seller'; // New employees are Sellers by default.

      const userDocRef = doc(firestore, 'users', user.uid);
      await setDoc(userDocRef, {
        id: user.uid,
        firstName: values.firstName,
        lastName: values.lastName,
        identityNumber: values.identityNumber,
        email: values.email,
        role: role,
        phoneNumber: values.phoneNumber,
        assignedBranchId: values.assignedBranchId,
      });

      const roleDocRef = doc(firestore, `roles_${role.toLowerCase()}`, user.uid);
      await setDoc(roleDocRef, { userId: user.uid });

      toast({
        title: 'Empleado agregado',
        description: `El empleado ${values.firstName} ha sido creado con rol de Vendedor.`,
      });
      setOpen(false);
      form.reset();
      onSuccess?.();

    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al crear empleado',
        description: error.message || 'No se pudo crear el empleado.',
      });
      console.error('Error creating employee: ', error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1">
          <PlusCircle className="h-3.5 w-3.5" />
          <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
            Agregar Empleado
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Agregar Nuevo Empleado</DialogTitle>
              <DialogDescription>
                Complete los detalles. El nuevo empleado será creado con el rol de "Vendedor".
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-4">
              <FormField control={form.control} name="firstName" render={({ field }) => (<FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="lastName" render={({ field }) => (<FormItem><FormLabel>Apellido</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="identityNumber" render={({ field }) => (<FormItem><FormLabel>Nº Identidad</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="assignedBranchId" render={({ field }) => (
                <FormItem>
                  <FormLabel>Sucursal Asignada</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value} disabled={isBranchLoading}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Seleccione una sucursal" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {branches.map(branch => (
                        <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="email" render={({ field }) => (<FormItem><FormLabel>Correo Electrónico</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="password" render={({ field }) => (<FormItem><FormLabel>Contraseña</FormLabel><FormControl><Input type="password" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="phoneNumber" render={({ field }) => (<FormItem><FormLabel>Teléfono</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando...' : 'Guardar Empleado'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
