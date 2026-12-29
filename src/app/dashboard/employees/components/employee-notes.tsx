
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, arrayUnion, arrayRemove, collection, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useCurrentDashboardUser } from '../../layout';
import type { ProfileNote, UserProfile } from '@/lib/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Trash2, Loader2, RefreshCcw } from 'lucide-react';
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

interface EmployeeNotesProps {
  employee: UserProfile;
  onNoteAdded: () => void;
}

export function EmployeeNotes({ employee, onNoteAdded }: EmployeeNotesProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const {
    userProfile: currentUserProfile,
    isOwner,
    isManager,
  } = useCurrentDashboardUser();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingNote, setDeletingNote] = useState<ProfileNote | null>(null);
  const [confirmationText, setConfirmationText] = useState('');

  const form = useForm<z.infer<typeof noteSchema>>({
    resolver: zodResolver(noteSchema),
    defaultValues: { text: '' },
  });

  const canManageNotes = isOwner || isManager;
  const canAddNote = canManageNotes || (currentUserProfile && currentUserProfile.id === employee.id);

  const onSubmit = async (values: z.infer<typeof noteSchema>) => {
    if (!firestore || !currentUserProfile || !employee.identityNumber) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'No se pudo sincronizar la nota.',
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const batch = writeBatch(firestore);
      const newNote: ProfileNote = {
        text: values.text,
        date: new Date().toISOString(),
        authorId: currentUserProfile.id,
        authorName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };

      // Sync across all user profiles with same identity
      const usersQuery = query(collection(firestore, 'users'), where('identityNumber', '==', employee.identityNumber));
      const usersSnap = await getDocs(usersQuery);
      usersSnap.forEach(d => {
          batch.update(d.ref, { notes: arrayUnion(newNote) });
      });

      // Sync across all customer profiles with same identity
      const customersQuery = query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', employee.identityNumber));
      const customersSnap = await getDocs(customersQuery);
      customersSnap.forEach(d => {
          batch.update(d.ref, { notes: arrayUnion(newNote) });
      });

      await batch.commit();
      
      toast({
        title: 'Nota Sincronizada Globalmente',
        description: 'La nota se ha guardado en el perfil de empleado y cliente vinculados.',
      });
      form.reset();
      onNoteAdded();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al agregar nota',
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!firestore || !deletingNote || !employee.identityNumber) return;
    try {
      const batch = writeBatch(firestore);
      
      const usersQuery = query(collection(firestore, 'users'), where('identityNumber', '==', employee.identityNumber));
      const usersSnap = await getDocs(usersQuery);
      usersSnap.forEach(d => {
          batch.update(d.ref, { notes: arrayRemove(deletingNote) });
      });

      const customersQuery = query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', employee.identityNumber));
      const customersSnap = await getDocs(customersQuery);
      customersSnap.forEach(d => {
          batch.update(d.ref, { notes: arrayRemove(deletingNote) });
      });

      await batch.commit();
      toast({ title: 'Nota Eliminada Globalmente' });
      onNoteAdded();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al eliminar nota',
        description: error.message,
      });
    } finally {
      setDeletingNote(null);
      setConfirmationText('');
    }
  };

  const sortedNotes = [...(employee.notes || [])].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!open) {
          setDeletingNote(null);
          setConfirmationText('');
        }
      }}
    >
      <Card className="border-primary/20">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
              Notas Globales
              <RefreshCcw className="h-3 w-3 text-muted-foreground animate-pulse" />
          </CardTitle>
          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-tighter">
              Sincronizadas por ID: {employee.identityNumber}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {canAddNote && (
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
                <FormField
                  control={form.control}
                  name="text"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea
                          placeholder="Añadir nota sincronizada..."
                          {...field}
                          className="text-xs"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" size="sm" disabled={isSubmitting} className="w-full">
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sincronizar Nota'}
                </Button>
              </form>
            </Form>
          )}
          <ScrollArea className="h-60 w-full rounded-md border p-2 bg-muted/5">
            <div className="space-y-3">
              {sortedNotes.length > 0 ? (
                sortedNotes.map((note, index) => {
                   const canDelete =
                    currentUserProfile &&
                    (currentUserProfile.id === note.authorId ||
                      isOwner ||
                      isManager);
                  return (
                    <div key={index} className="group relative text-xs border-b border-muted-foreground/10 pb-2 last:border-0 pt-1">
                      <p className="font-semibold">
                        {note.authorName}{' '}
                        <span className="text-muted-foreground font-normal opacity-70">
                          - {new Date(note.date).toLocaleString('es-HN')}
                        </span>
                      </p>
                      <p className="text-muted-foreground italic leading-relaxed">"{note.text}"</p>
                      {canDelete && (
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute top-0 right-0 h-6 w-6 opacity-0 group-hover:opacity-100"
                            onClick={() => setDeletingNote(note)}
                          >
                            <Trash2 className="h-3 w-3 text-destructive" />
                          </Button>
                        </AlertDialogTrigger>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-center text-[10px] text-muted-foreground pt-4">
                  Sin notas vinculadas para este ID.
                </p>
              )}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
      {deletingNote && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Está seguro de que desea eliminar esta nota global?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará la nota de todos los perfiles asociados a este ID. Para confirmar, escriba{' '}
              <strong>eliminar</strong> a continuación.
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
              Eliminar de todas partes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
