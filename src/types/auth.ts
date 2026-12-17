export type UserRole = "CUSTOMER" | "CATERING_MANAGER" | "ADMIN";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: UserRole;
}
