import type { Metadata } from "next";
import { signInAction } from "../actions";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Welcome back
      </h1>
      <p className="mt-2 text-sm text-muted">Sign in to your ROOMKIT account.</p>
      <div className="mt-8">
        <AuthForm mode="sign-in" action={signInAction} />
      </div>
    </>
  );
}
