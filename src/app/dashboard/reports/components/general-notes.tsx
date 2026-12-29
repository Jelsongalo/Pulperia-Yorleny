'use client';

import { useState, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, addDoc, doc, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useCurrentDashboardUser } from '../../layout';
import type { GeneralNote } from '@/lib/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Trash2 } from 'lucide-react';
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

const noteSchema = z.object({
  text: z.string().min(1, 'La nota no puede estar vacía.'),
});

export function GeneralNotes() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile, isOwner, isManager } = useCurrentDashboardUser();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [confirmationText, setConfirmationText] = useState('');

  const notesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'general_notes') : null), [firestore]);
  const { data: notes, isLoading, refetch } = useCollection<GeneralNote>(notesQuery);

  const form = useForm<z.infer<typeof noteSchema>>({
    resolver: zodResolver(noteSchema),
    defaultValues: { text: '' },
  });

  const onSubmit = async (values: z.infer<typeof noteSchema>) => {
    if (!firestore || !currentUserProfile) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar la nota.' });
      return;
    }
    setIsSubmitting(true);
    try {
      const newNote: Omit<GeneralNote, 'id'> = {
        text: values.text,
        date: new Date().toISOString(),
        authorId: currentUserProfile.id,
        authorName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      await addDoc(collection(firestore, 'general_notes'), newNote);
      toast({ title: 'Nota Agregada' });
      form.reset();
      refetch();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error al agregar nota', description: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };
  
  const handleDelete = async () => {
    if (!firestore || !deletingNoteId) return;
    try {
      await deleteDoc(doc(firestore, 'general_notes', deletingNoteId));
      toast({ title: 'Nota Eliminada' });
      refetch();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error al eliminar nota', description: error.message });
    } finally {
      setDeletingNoteId(null);
      setConfirmationText('');
    }
  };

  const sortedNotes = useMemo(() => {
    if (!notes) return [];
    return [...notes].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [notes]);

  return (
    <AlertDialog onOpenChange={(open) => { if (!open) { setDeletingNoteId(null); setConfirmationText(''); }}}>
      <Card>
        <CardHeader>
          <CardTitle>Notas Generales</CardTitle>
          <CardDescription>Un espacio para comunicados, recordatorios o apuntes importantes para el equipo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
              <FormField
                control={form.control}
                name="text"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Textarea placeholder="Escriba una nueva nota..." {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Guardando...' : 'Guardar Nota'}
              </Button>
            </form>
          </Form>
          <ScrollArea className="h-72 w-full rounded-md border p-4">
            <div className="space-y-4">
              {isLoading && <Skeleton className="h-20 w-full" />}
              {!isLoading && sortedNotes.length > 0 ? (
                sortedNotes.map((note) => {
                  const canDelete = currentUserProfile && (currentUserProfile.id === note.authorId || isOwner || isManager);
                  return (
                    <div key={note.id} className="group relative pt-2">
                      <p className="text-sm font-semibold">{note.authorName} <span className="text-xs text-muted-foreground font-normal">- {new Date(note.date).toLocaleString('es-HN')}</span></p>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{note.text}</p>
                      {canDelete && (
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute top-0 right-0 h-7 w-7 opacity-0 group-hover:opacity-100"
                            onClick={(e) => { e.stopPropagation(); setDeletingNoteId(note.id); }}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </AlertDialogTrigger>
                      )}
                    </div>
                  )
                })
              ) : !isLoading ? (
                <p className="text-center text-sm text-muted-foreground pt-4">No hay notas generales.</p>
              ) : null}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Está seguro de que desea eliminar esta nota?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción no se puede deshacer. Para confirmar, escriba <strong>eliminar</strong> a continuación.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Input 
          value={confirmationText}
          onChange={(e) => setConfirmationText(e.target.value)}
          placeholder="eliminar"
          autoFocus
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete} 
            disabled={confirmationText !== 'eliminar'}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
