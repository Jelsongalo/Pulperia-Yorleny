
'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { useAuth, useUser, useFirestore } from '@/firebase';
import {
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { useToast } from '@/hooks/use-toast';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';

const formSchema = z.object({
  email: z.string().email('Debe ser un correo electrónico válido.'),
  password: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres.'),
});

export default function LoginPage() {
  const router = useRouter();
  const loginImage = PlaceHolderImages.find((img) => img.id === 'login-image');
  const auth = useAuth();
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const handleLogin = async (values: z.infer<typeof formSchema>) => {
    if (!auth || !firestore) {
      toast({
        variant: 'destructive',
        title: 'Error de Firebase',
        description: 'El servicio de autenticación no está disponible. Verifique su conexión.',
      });
      return;
    }

    try {
      // Intentamos configurar la persistencia de sesión
      await setPersistence(auth, browserSessionPersistence);

      // Procedemos al inicio de sesión
      await signInWithEmailAndPassword(
        auth,
        values.email,
        values.password
      );
      
      router.push('/dashboard');
    } catch (error: any) {
      let errorMessage = 'Credenciales incorrectas. Por favor, intente de nuevo.';
      
      if (error.code === 'auth/configuration-not-found') {
          errorMessage = 'El método de inicio de sesión por contraseña no está habilitado o las llaves de configuración son inválidas.';
      } else if (error.code === 'auth/api-key-not-valid') {
          errorMessage = 'La API Key de Firebase no es válida para este dominio.';
      } else if (error.code === 'auth/network-request-failed') {
          errorMessage = 'Error de red. Verifique su conexión a internet.';
      } else if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
          errorMessage = 'Usuario o contraseña incorrectos.';
      }

      toast({
        variant: 'destructive',
        title: 'Error de inicio de sesión',
        description: errorMessage,
      });
    }
  };

  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
      toast({
        title: 'Sesión cerrada',
        description: 'Puede iniciar sesión de nuevo.',
      });
    }
  };

  if (isUserLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        Cargando...
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-primary font-headline">Ya ha iniciado sesión</h1>
          <p className="text-muted-foreground font-body">
            Detectamos una sesión activa para:
          </p>
          <p className="font-semibold">{user.email}</p>
        </div>
        <div className="flex gap-4">
          <Button onClick={() => router.push('/dashboard')}>
            Ir al Dashboard
          </Button>
          <Button variant="outline" onClick={handleLogout}>
            Cerrar Sesión e Intercambiar Usuario
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full lg:grid lg:min-h-screen lg:grid-cols-2 xl:min-h-screen">
      <div className="flex items-center justify-center py-12">
        <div className="mx-auto grid w-[350px] gap-6">
          <div className="grid gap-2 text-center">
            <div className="flex justify-center">
              <Image
                src="/logo.png"
                alt="Pulpería Yorleny Logo"
                width={80}
                height={80}
              />
            </div>
            <h1 className="text-3xl font-headline text-primary">
              Pulpería Yorleny
            </h1>
            <p className="text-balance text-muted-foreground font-body">
              Ingrese sus credenciales para acceder al sistema
            </p>
          </div>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(handleLogin)}
              className="grid gap-4"
              autoComplete="off"
            >
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <Label htmlFor="email">Usuario (Correo)</Label>
                    <FormControl>
                      <Input 
                        id="email" 
                        placeholder="empleado@galoscorp.com" 
                        {...field} 
                        autoComplete="off"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center">
                      <Label htmlFor="password">Contraseña</Label>
                    </div>
                    <FormControl>
                      <Input 
                        id="password" 
                        type="password" 
                        {...field} 
                        autoComplete="new-password"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button
                type="submit"
                className="w-full font-headline tracking-wider"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting
                  ? 'Iniciando Sesión...'
                  : 'Iniciar Sesión'}
              </Button>
            </form>
          </Form>
          <div className="mt-4 text-center text-sm">
            <p className="text-muted-foreground">
              © 2026 Galo's Corporation. Todos los derechos reservados.
            </p>
          </div>
        </div>
      </div>
      <div className="hidden bg-muted lg:block">
        {loginImage && (
          <Image
            src={loginImage.imageUrl}
            alt={loginImage.description}
            width="1200"
            height="1800"
            data-ai-hint={loginImage.imageHint}
            className="h-full w-full object-cover dark:brightness-[0.2] dark:grayscale"
          />
        )}
      </div>
    </div>
  );
}
