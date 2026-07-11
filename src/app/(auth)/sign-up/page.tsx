import type { Metadata } from "next";
import { signUpAction } from "../actions";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Create your account
      </h1>
      <p className="mt-2 text-sm text-muted">
        Private beta — your projects and room photos stay private by default.
      </p>
      <div className="mt-8">
        <AuthForm mode="sign-up" action={signUpAction} />
      </div>
    </>
  );
}
