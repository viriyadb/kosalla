import { Suspense } from "react";
import { onest } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import LoginForm from "./login-form";

export const metadata = {
  title: "Masuk - Kosalla",
};

function LoadingFallback() {
  return (
    <div className={cn("portal-theme", onest.variable)}>
      <div className="flex min-h-screen items-center justify-center bg-[#0e4a4f] p-4">
        <p className="text-[15px] font-semibold text-white">Memuat…</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <LoginForm />
    </Suspense>
  );
}
