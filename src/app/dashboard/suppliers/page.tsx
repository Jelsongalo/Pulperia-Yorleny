'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Phone, Mail, Globe, MessageCircle, MoreHorizontal, Search, UserCircle, Pencil, Trash2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, doc, deleteDoc } from 'firebase/firestore';
import type { Supplier } from '@/lib/types';
import { AddSupplierDialog } from './components/add-supplier-dialog';
import { EditSupplierDialog } from './components/edit-supplier-dialog';
import { useToast } from '@/hooks/use-toast';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useCurrentDashboardUser } from '../layout';

export default function SuppliersPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { isOwner, isManager } = useCurrentDashboardUser();
  const [searchTerm, setSearchTerm] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);

  const suppliersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'suppliers') : null), [firestore]);
  const { data: supplierList, isLoading, refetch } = useCollection<Supplier>(suppliersQuery);

  const filteredSuppliers = useMemo(() => {
    if (!supplierList) return [];
    return supplierList.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [supplierList, searchTerm]);

  const handleDelete = async () => {
    if (!firestore || !deletingSupplier) return;
    try {
      await deleteDoc(doc(firestore, 'suppliers', deletingSupplier.id));
      toast({ title: 'Proveedor Eliminado' });
      refetch();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setDeletingSupplier(null);
    }
  };

  if (!isOwner && !isManager) {
    return <div className="p-10 text-center">Acceso restringido. Solo para Gerentes y Dueños.</div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-3xl font-headline">Proveedores</CardTitle>
            <CardDescription>Directorio de contactos y gestión de pedidos con proveedores.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar proveedor..."
                className="pl-8 w-64"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <AddSupplierDialog onSuccess={refetch} />
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre / Empresa</TableHead>
                <TableHead>Email Principal</TableHead>
                <TableHead>Contacto Rápido</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-12 w-full" /></TableCell></TableRow>
                ))
              ) : filteredSuppliers.map((supplier) => (
                <TableRow key={supplier.id}>
                  <TableCell className="font-medium">{supplier.name}</TableCell>
                  <TableCell className="text-sm">
                    {supplier.emails && supplier.emails.length > 0 ? (
                      <div className="flex flex-col">
                        <span>{supplier.emails[0]}</span>
                        {supplier.emails.length > 1 && (
                          <span className="text-xs text-muted-foreground">+{supplier.emails.length - 1} más</span>
                        )}
                      </div>
                    ) : 'Sin correo'}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {supplier.phone && (
                        <Button variant="outline" size="icon" asChild title="Llamar" className="h-8 w-8">
                          <a href={`tel:${supplier.phone}`}><Phone className="h-3 w-3" /></a>
                        </Button>
                      )}
                      {supplier.whatsapp && (
                        <Button variant="outline" size="icon" asChild title="WhatsApp" className="h-8 w-8 text-green-600 border-green-200 hover:bg-green-50">
                          <a href={`https://wa.me/${supplier.whatsapp.replace(/\D/g,'')}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-3 w-3" /></a>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Gestión</DropdownMenuLabel>
                        <DropdownMenuItem asChild>
                          <Link href={`/dashboard/suppliers/${supplier.id}`}>
                            <UserCircle className="mr-2 h-4 w-4" /> Ver Perfil
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setEditingSupplier(supplier)}>
                          <Pencil className="mr-2 h-4 w-4" /> Editar
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setDeletingSupplier(supplier)} className="text-red-600 focus:text-red-600 focus:bg-red-50">
                          <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {!isLoading && filteredSuppliers.length === 0 && (
                <TableRow><TableCell colSpan={4} className="h-24 text-center text-muted-foreground">No se encontraron proveedores.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <EditSupplierDialog
        open={!!editingSupplier}
        onOpenChange={(open) => !open && setEditingSupplier(null)}
        supplier={editingSupplier}
        onSuccess={refetch}
      />

      <AlertDialog open={!!deletingSupplier} onOpenChange={(open) => !open && setDeletingSupplier(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Está seguro de eliminar a este proveedor?</AlertDialogTitle>
            <AlertDialogDescription>Se perderá toda la información de contacto y notas asociadas. Esta acción no se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">Eliminar Definitivamente</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
