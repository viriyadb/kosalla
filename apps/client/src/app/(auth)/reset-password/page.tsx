import { Suspense } from "react";
import ResetPasswordForm from "./reset-password-form";

export const metadata = {
  title: "Buat password baru - Kosalla Ticketing System",
};

// useSearchParams butuh Suspense, sama seperti halaman masuk.
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
