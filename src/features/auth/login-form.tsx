"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const loginSchema = z.object({
  email: z.email("Masukkan alamat email yang valid."),
  password: z.string().min(6, "Password minimal 6 karakter."),
});
type LoginValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginValues) {
    setFormError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setFormError(payload.error ?? "Login belum berhasil.");
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(next?.startsWith("/") ? next : "/dashboard");
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
      {formError ? <div role="alert" className="rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] px-3 py-2.5 text-sm text-[#a51419]">{formError}</div> : null}
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-semibold">Email</label>
        <Input id="email" type="email" autoComplete="email" placeholder="nama@perusahaan.com" aria-invalid={Boolean(errors.email)} {...register("email")} />
        {errors.email ? <p className="mt-1 text-xs text-[#c5181e]">{errors.email.message}</p> : null}
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
        <div className="relative">
          <Input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" className="pr-11" aria-invalid={Boolean(errors.password)} {...register("password")} />
          <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-1 top-1 grid size-8 place-items-center rounded text-[#626878] hover:bg-[#f0f1f4]" aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
        </div>
        {errors.password ? <p className="mt-1 text-xs text-[#c5181e]">{errors.password.message}</p> : null}
      </div>
      <Button className="w-full" size="lg" disabled={isSubmitting}>{isSubmitting ? <><Loader2 className="animate-spin" size={17} />Memverifikasi…</> : "Masuk"}</Button>
    </form>
  );
}
