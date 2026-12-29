'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, query, where } from 'firebase/firestore';
import type { Supplier, CompanyDebt } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { 
    ArrowLeft, 
    Phone, 
    Mail, 
    Globe, 
    MessageCircle, 
    Pencil, 
    User, 
    Calendar,
    ExternalLink,
    Wallet
} from 'lucide-react';
import { useState, useMemo } from 'react';
import { EditSupplierDialog } from '../components/edit-supplier-dialog';
import { SupplierNotes } from '../components/supplier-notes';

export default function SupplierProfilePage() {
  const params = useParams();
  const supplierId = params.id as string;
  const firestore = useFirestore();
  const [isEditing, setIsEditing] = useState(false);

  const supplierDocRef = useMemoFirebase(() => (firestore && supplierId ? doc(firestore, 'suppliers', supplierId) : null), [firestore, supplierId]);
  const { data: supplier, isLoading, refetch } = useDoc<Supplier>(supplierDocRef);

  const companyDebtsQuery = useMemoFirebase(() => (firestore && supplierId ? query(collection(firestore, 'company_debts'), where('entityId', '==', supplierId)) : null), [firestore, supplierId]);
  const { data: companyDebts, isLoading: isLoadingDebts } = useCollection<CompanyDebt>(companyDebtsQuery);

  const formatDate = (dateString?: string) => dateString ? new Date(dateString).toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A';
  const formatCurrency = (value?: number) => `L ${(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totalWeOwe = useMemo(() => {
    return companyDebts?.filter(d => d.status === 'active').reduce((acc, d) => acc + d.remainingBalance, 0) || 0;
  }, [companyDebts]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-32" />
        <Card><CardHeader><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-48" /></CardHeader><CardContent><Skeleton className="h-40 w-full" /></CardContent></Card>
      </div>
    );
  }

  if (!supplier) {
    return (
      <div className="text-center py-20">
        <h2 className="text-2xl font-bold">Proveedor no encontrado</h2>
        <Button asChild variant="link" className="mt-4"><Link href="/dashboard/suppliers">Volver a la lista</Link></Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/suppliers"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Proveedores</Link>
        </Button>
        <Button onClick={() => setIsEditing(true)} size="sm">
          <Pencil className="mr-2 h-4 w-4" /> Editar Perfil
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-1 space-y-6">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="h-6 w-6" />
                </div>
                <div>
                  <CardTitle className="text-xl font-headline">{supplier.name}</CardTitle>
                  <CardDescription>Perfil del Proveedor</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="flex flex-col gap-1 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Registrado el {formatDate(supplier.createdAt)}
                </div>
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  Por: {supplier.createdByName}
                </div>
              </div>
            </CardContent>
          </Card>

          {totalWeOwe > 0 && (
             <Card className="border-red-200 bg-red-50">
                <CardHeader className="pb-2"><CardTitle className="text-sm font-bold text-red-800 flex items-center gap-2"><Wallet className="h-4 w-4" /> CUENTAS POR PAGAR</CardTitle></CardHeader>
                <CardContent>
                    <p className="text-xs text-red-700">Deuda actual con este proveedor:</p>
                    <p className="text-2xl font-bold text-red-600">{formatCurrency(totalWeOwe)}</p>
                    <p className="text-[10px] text-red-500 italic mt-1">* Gestionar pagos en Finanzas &gt; Deudas</p>
                </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Canales de Contacto</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {supplier.phone && (
                <Button variant="outline" className="w-full justify-start gap-3" asChild>
                  <a href={`tel:${supplier.phone}`}>
                    <Phone className="h-4 w-4 text-primary" />
                    Llamar: {supplier.phone}
                  </a>
                </Button>
              )}
              {supplier.whatsapp && (
                <Button variant="outline" className="w-full justify-start gap-3 text-green-600 hover:text-green-700" asChild>
                  <a href={`https://wa.me/${supplier.whatsapp.replace(/\D/g,'')}`} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="h-4 w-4" />
                    WhatsApp
                  </a>
                </Button>
              )}
              {supplier.website && (
                <Button variant="outline" className="w-full justify-start gap-3" asChild>
                  <a href={supplier.website.startsWith('http') ? supplier.website : `https://${supplier.website}`} target="_blank" rel="noopener noreferrer">
                    <Globe className="h-4 w-4 text-blue-600" />
                    Sitio Web
                    <ExternalLink className="ml-auto h-3 w-3 opacity-50" />
                  </a>
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="md:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Direcciones de Correo</CardTitle>
              <CardDescription>Emails registrados para este proveedor.</CardDescription>
            </CardHeader>
            <CardContent>
              {supplier.emails && supplier.emails.length > 0 ? (
                <div className="grid gap-2">
                  {supplier.emails.map((email, idx) => (
                    <div key={idx} className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50">
                      <div className="flex items-center gap-3">
                        <Mail className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-medium">{email}</span>
                      </div>
                      <Button variant="ghost" size="sm" asChild>
                        <a href={`mailto:${email}`}>Enviar Correo</a>
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-sm text-muted-foreground py-6 border rounded-lg border-dashed">
                  No hay correos registrados.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Bitácora de Notas</CardTitle>
              <CardDescription>Seguimiento de pedidos, deudas y acuerdos comerciales.</CardDescription>
            </CardHeader>
            <CardContent>
              <SupplierNotes supplier={supplier} onNoteAdded={refetch} />
            </CardContent>
          </Card>
        </div>
      </div>

      <EditSupplierDialog 
        open={isEditing} 
        onOpenChange={setIsEditing} 
        supplier={supplier} 
        onSuccess={refetch} 
      />
    </div>
  );
}
