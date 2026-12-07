import { z } from 'zod';

export const AppRole = z.enum(['admin', 'member']);

export const Me = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: AppRole,
});
export type Me = z.infer<typeof Me>;

export const DevLoginRequest = z.object({ email: z.string().email() });

export const LoginResponse = z.object({ accessToken: z.string(), me: Me });
export type LoginResponse = z.infer<typeof LoginResponse>;
