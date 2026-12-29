
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useCurrentDashboardUser } from '../../layout';
import type { ProfileNote, Supplier } from '@/lib/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Trash2, Loader2 } from 'lucide-react';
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
} from '@/components/ui/alert-dialog';

const noteSchema = z.object({
  text: z.string().min(1, 'La nota no puede estar vacía.'),
});

interface SupplierNotesProps {
  supplier: Supplier;
  onNoteAdded: () => void;
}

export function SupplierNotes({ supplier, onNoteAdded }: SupplierNotesProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingNote, setDeletingNote] = useState<ProfileNote | null>(null);

  const form = useForm<z.infer<typeof noteSchema>>({
    resolver: zodResolver(noteSchema),
    defaultValues: { text: '' },
  });

  const onSubmit = async (values: z.infer<typeof noteSchema>) => {
    if (!firestore || !currentUserProfile) return;
    setIsSubmitting(true);
    try {
      const supplierRef = doc(firestore, 'suppliers', supplier.id);
      const newNote: ProfileNote = {
        text: values.text,
        date: new Date().toISOString(),
        authorId: currentUserProfile.id,
        authorName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      await updateDoc(supplierRef, { notes: arrayUnion(newNote) });
      toast({ title: 'Nota Guardada' });
      form.reset();
      onNoteAdded();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!firestore || !deletingNote) return;
    try {
      const supplierRef = doc(firestore, 'suppliers', supplier.id);
      await updateDoc(supplierRef, { notes: arrayRemove(deletingNote) });
      toast({ title: 'Nota Eliminada' });
      onNoteAdded();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setDeletingNote(null);
    }
  };

  const sortedNotes = [...(supplier.notes || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="space-y-4">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
          <FormField
            control={form.control}
            name="text"
            render={({ field }) => (
              <FormItem>
                <FormControl><Textarea placeholder="Ej: Próximo pedido el lunes, Deuda pendiente de L 500..." {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" size="sm" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar Nota
          </Button>
        </form>
      </Form>
      <ScrollArea className="h-60 w-full rounded-md border p-4">
        <div className="space-y-4">
          {sortedNotes.length > 0 ? (
            sortedNotes.map((note, index) => (
              <div key={index} className="group relative border-b pb-2 last:border-0">
                <div className="flex justify-between items-start">
                    <p className="text-xs font-semibold">{note.authorName} <span className="text-muted-foreground font-normal">- {new Date(note.date).toLocaleString('es-HN')}</span></p>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100"><Trash2 className="h-3 w-3 text-destructive" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader><AlertDialogTitle>¿Eliminar nota?</AlertDialogTitle><AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription></AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => { setDeletingNote(note); handleDelete(); }} className="bg-destructive text-destructive-foreground">Eliminar</AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap mt-1">{note.text}</p>
              </div>
            ))
          ) : (
            <p className="text-center text-xs text-muted-foreground py-10">No hay notas registradas para este proveedor.</p>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
