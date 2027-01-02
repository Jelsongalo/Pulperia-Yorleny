'use client';

import { useMemo, useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where, doc, deleteDoc, getDocs, writeBatch } from 'firebase/firestore';
import type { MissingProductRequest } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useBranch, useCurrentDashboardUser } from '../../layout';
import { Trash2, CheckCircle2, Loader2, FileDown } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

type GroupedRequest = {
    productName: string;
    count: number;
    lastRequested: string;
};

export function MissingProductsReport() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { activeBranchId } = useBranch();
    const { isOwner, isManager } = useCurrentDashboardUser();
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

    const missingQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        if (isOwner) return collection(firestore, 'missing_product_requests');
        if (activeBranchId) return query(collection(firestore, 'missing_product_requests'), where('branchId', '==', activeBranchId));
        return null;
    }, [firestore, activeBranchId, isOwner]);

    const { data: allRequests, isLoading, refetch } = useCollection<MissingProductRequest>(missingQuery);

    const requests = useMemo(() => {
        if (!allRequests) return [];
        if (isOwner && activeBranchId) {
            return allRequests.filter(r => r.branchId === activeBranchId || (!r.branchId && activeBranchId === 'main'));
        }
        return allRequests;
    }, [allRequests, activeBranchId, isOwner]);

    const groupedRequests = useMemo(() => {
        const groups = new Map<string, GroupedRequest>();

        requests.forEach(req => {
            const name = req.productName.toLowerCase().trim();
            const existing = groups.get(name);
            if (existing) {
                existing.count += 1;
                if (new Date(req.requestedAt) > new Date(existing.lastRequested)) {
                    existing.lastRequested = req.requestedAt;
                }
            } else {
                groups.set(name, {
                    productName: req.productName,
                    count: 1,
                    lastRequested: req.requestedAt,
                });
            }
        });

        return Array.from(groups.values()).sort((a, b) => b.count - a.count);
    }, [requests]);

    const handleDownloadPDF = () => {
        if (groupedRequests.length === 0) {
            toast({ variant: 'destructive', title: "Lista vacía", description: "No hay productos faltantes para exportar." });
            return;
        }

        setIsGeneratingPdf(true);
        try {
            const doc = new jsPDF();
            const pageCenter = doc.internal.pageSize.getWidth() / 2;
            let y = 20;

            // Header
            doc.setFontSize(18);
            doc.setFont('helvetica', 'bold');
            doc.text("Reporte de Productos Faltantes", pageCenter, y, { align: 'center' });
            y += 10;
            
            doc.setFontSize(12);
            doc.setFont('helvetica', 'normal');
            doc.text(`Pulpería Yorleny`, pageCenter, y, { align: 'center' });
            y += 6;
            doc.text(`Fecha de Generación: ${new Date().toLocaleString('es-HN')}`, pageCenter, y, { align: 'center' });
            y += 10;

            // Table
            autoTable(doc, {
                startY: y,
                head: [['Producto', 'Cant. Veces Solicitado', 'Última Fecha']],
                body: groupedRequests.map(g => [
                    g.productName.toUpperCase(),
                    g.count.toString(),
                    new Date(g.lastRequested).toLocaleDateString('es-HN')
                ]),
                theme: 'grid',
                headStyles: { fillColor: [46, 125, 50], halign: 'center' },
                columnStyles: {
                    1: { halign: 'center' },
                    2: { halign: 'center' }
                }
            });

            doc.save(`productos_faltantes_${new Date().toISOString().split('T')[0]}.pdf`);
            toast({ title: "Reporte Generado", description: "El PDF se ha descargado correctamente." });
        } catch (error) {
            toast({ variant: 'destructive', title: "Error", description: "No se pudo generar el PDF." });
        } finally {
            setIsGeneratingPdf(false);
        }
    };

    const handleDeleteSingle = async (id: string) => {
        if (!firestore) return;
        setProcessingId(id);
        try {
            await deleteDoc(doc(firestore, 'missing_product_requests', id));
            toast({ title: "Petición eliminada" });
            refetch();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setProcessingId(null);
        }
    };

    const handleDeleteGroup = async (productName: string) => {
        if (!firestore) return;
        setProcessingId(productName);
        try {
            const q = query(
                collection(firestore, 'missing_product_requests'), 
                where('productName', '==', productName)
            );
            const snap = await getDocs(q);
            const batch = writeBatch(firestore);
            
            snap.forEach((d) => {
                batch.delete(d.ref);
            });

            await batch.commit();
            toast({ title: "Producto surtido", description: `Se eliminaron todas las peticiones de ${productName}.` });
            refetch();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setProcessingId(null);
        }
    };

    const canManage = isOwner || isManager;

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="font-headline">Análisis de Productos Faltantes</CardTitle>
                        <CardDescription>
                            Productos que los clientes han buscado en esta sucursal pero no estaban en stock.
                        </CardDescription>
                    </div>
                    <Button 
                        variant="outline" 
                        onClick={handleDownloadPDF} 
                        disabled={isGeneratingPdf || groupedRequests.length === 0}
                        className="gap-2"
                    >
                        {isGeneratingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                        Descargar PDF
                    </Button>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Resumen por Producto</CardTitle>
                                <CardDescription>Haga clic en el check cuando el producto ya haya sido surtido.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Producto</TableHead>
                                            <TableHead className="text-center">Veces</TableHead>
                                            <TableHead className="text-right">Acción</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {isLoading ? (
                                            Array.from({ length: 5 }).map((_, i) => (
                                                <TableRow key={i}><TableCell colSpan={3}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                                            ))
                                        ) : groupedRequests.length > 0 ? (
                                            groupedRequests.map((group, idx) => (
                                                <TableRow key={idx}>
                                                    <TableCell className="font-medium capitalize">{group.productName}</TableCell>
                                                    <TableCell className="text-center">
                                                        <Badge variant={group.count > 3 ? "destructive" : "secondary"}>
                                                            {group.count}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        {canManage && (
                                                            <AlertDialog>
                                                                <AlertDialogTrigger asChild>
                                                                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-green-600 hover:text-green-700 hover:bg-green-50" disabled={processingId === group.productName}>
                                                                        {processingId === group.productName ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                                                                    </Button>
                                                                </AlertDialogTrigger>
                                                                <AlertDialogContent>
                                                                    <AlertDialogHeader>
                                                                        <AlertDialogTitle>¿Marcar como surtido?</AlertDialogTitle>
                                                                        <AlertDialogDescription>
                                                                            Esto eliminará las <strong>{group.count}</strong> peticiones registradas para "<strong>{group.productName}</strong>". Hágalo solo si ya trajo stock de este artículo.
                                                                        </AlertDialogDescription>
                                                                    </AlertDialogHeader>
                                                                    <AlertDialogFooter>
                                                                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                                                        <AlertDialogAction onClick={() => handleDeleteGroup(group.productName)} className="bg-green-600 hover:bg-green-700">Confirmar</AlertDialogAction>
                                                                    </AlertDialogFooter>
                                                                </AlertDialogContent>
                                                            </AlertDialog>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        ) : (
                                            <TableRow><TableCell colSpan={3} className="text-center h-24 text-muted-foreground">No hay registros de productos faltantes.</TableCell></TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Registro Individual</CardTitle>
                                <CardDescription>Historial detallado de quién y cuándo se pidió.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Producto</TableHead>
                                            <TableHead className="text-right">Acción</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {isLoading ? (
                                            Array.from({ length: 5 }).map((_, i) => (
                                                <TableRow key={i}><TableCell colSpan={2}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                                            ))
                                        ) : requests.length > 0 ? (
                                            [...requests].sort((a,b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()).slice(0, 15).map((req) => (
                                                <TableRow key={req.id} className="group">
                                                    <TableCell>
                                                        <div className="text-xs font-medium capitalize">{req.productName}</div>
                                                        <div className="text-[10px] text-muted-foreground">
                                                            {new Date(req.requestedAt).toLocaleDateString('es-HN')} por {req.requestedByName}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        {canManage && (
                                                            <Button 
                                                                variant="ghost" 
                                                                size="sm" 
                                                                className="h-7 w-7 p-0 text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                                                                onClick={() => handleDeleteSingle(req.id)}
                                                                disabled={processingId === req.id}
                                                            >
                                                                {processingId === req.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                                            </Button>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        ) : (
                                            <TableRow><TableCell colSpan={2} className="text-center h-24 text-muted-foreground">Sin historial.</TableCell></TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
