"use client";

// مُنت‌آموز — login/register dialog (tabs), controlled by the global store.

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { api, bumpAuthEpoch } from "@/lib/client";
import { ROLES } from "@/lib/constants";
import type { PublicUser } from "@/lib/types";
import { InfoNote, Spinner } from "./bits";
import { useEduStore } from "./store";

type FieldErrors = Partial<
  Record<"loginEmail" | "loginPassword" | "regName" | "regEmail" | "regPassword", string>
>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthDialog() {
  const { authOpen, authHint, closeAuth, setUser, pendingHash, setPendingHash } = useEduStore();
  const { toast } = useToast();

  const [tab, setTab] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  // PD-0006 #1 — «مرا به خاطر بسپار» starts checked on phones. "Mobile" is the
  // viewport width below lg, the same boundary the dark mobile shell uses; the
  // checkbox only renders once the dialog opens, so this never touches SSR.
  const [rememberMe, setRememberMe] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches
  );

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regRole, setRegRole] = useState<string>(ROLES[0]);
  // P10 — honeypot: visually hidden, tabbable=false; humans never fill it
  const [websiteHoneypot, setWebsiteHoneypot] = useState("");
  // P92.9 — the sample-account hint is shown only when the server flag is on.
  const [demoCredentials, setDemoCredentials] = useState(false);

  useEffect(() => {
    if (!authOpen) return;
    let alive = true;
    void api<{ demoCredentials: boolean }>("/config")
      .then((cfg) => {
        if (alive) setDemoCredentials(Boolean(cfg.demoCredentials));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [authOpen]);

  // Reset stale error/busy whenever the dialog reopens — adjust state during
  // render on prop change (react.dev/learn/you-might-not-need-an-effect).
  const [prevAuthOpen, setPrevAuthOpen] = useState(authOpen);
  if (authOpen !== prevAuthOpen) {
    setPrevAuthOpen(authOpen);
    if (authOpen) {
      setError(null);
      setFieldErrors({});
      setBusy(false);
    }
  }

  function clearFieldError(field: keyof FieldErrors) {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  function validate(mode: "login" | "register"): FieldErrors {
    const errors: FieldErrors = {};
    if (mode === "login") {
      if (!loginEmail.trim()) errors.loginEmail = "نشانی ایمیل را وارد کنید.";
      else if (!EMAIL_RE.test(loginEmail.trim())) {
        errors.loginEmail = "قالب ایمیل درست نیست؛ نمونه: name@example.com";
      }
      if (!loginPassword) errors.loginPassword = "رمز عبور را وارد کنید.";
      return errors;
    }
    if (!regName.trim()) errors.regName = "نام و نام‌خانوادگی را وارد کنید.";
    if (!regEmail.trim()) errors.regEmail = "نشانی ایمیل را وارد کنید.";
    else if (!EMAIL_RE.test(regEmail.trim())) {
      errors.regEmail = "قالب ایمیل درست نیست؛ نمونه: name@example.com";
    }
    if (regPassword.length < 6) errors.regPassword = "رمز عبور باید حداقل ۶ کاراکتر باشد.";
    return errors;
  }

  async function submit(mode: "login" | "register") {
    const validationErrors = validate(mode);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setError(null);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    setError(null);
    try {
      const body =
        mode === "login"
          ? { email: loginEmail.trim(), password: loginPassword, rememberMe }
          : {
              email: regEmail.trim(),
              password: regPassword,
              fullName: regName.trim(),
              role: regRole,
              website: websiteHoneypot, // honeypot — must stay empty
            };
      const { user } = await api<{ user: PublicUser }>(
        mode === "login" ? "/auth/login" : "/auth/register",
        { method: "POST", json: body }
      );
      bumpAuthEpoch();
      setUser(user);
      const pending = pendingHash;
      setPendingHash(null);
      closeAuth();
      // Server error pages (/missing-page, /lab2/demo/401) have a non-root
      // pathname: hash mutation would keep that error route mounted.
      const offRoot = window.location.pathname !== "/";
      // P92.6 — a gated action (e.g. the upload wizard) resumes after login and
      // takes precedence over the first-login welcome.
      if (pending) {
        if (offRoot) window.location.assign(`/${pending}`);
        else if (window.location.hash !== pending) window.location.hash = pending;
      } else if (offRoot) {
        window.location.assign("/");
      } else {
        // P16 — first-login welcome: on the FIRST explicit login/register (not on
        // session restores, which never go through here), land first-timers on
        // the intro. The flag makes every later login stay wherever they were.
        try {
          if (!window.localStorage.getItem("montamooz_welcomed")) {
            window.localStorage.setItem("montamooz_welcomed", "1");
            if (window.location.hash === "" || window.location.hash === "#/") {
              window.location.hash = "#/welcome";
            }
          }
        } catch {
          // private-mode storage — skip the welcome, never break the login
        }
      }
      setLoginPassword("");
      setRegPassword("");
      setWebsiteHoneypot("");
      toast({
        title: `خوش آمدید ${user.fullName}!`,
        description: "حالا می‌توانید جزوه بگذارید، پیشنهاد اصلاح بدهید و بازخورد ثبت کنید.",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای نامشخص رخ داد.");
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error && (
    <p className="text-xs font-bold text-danger" role="alert">
      {error}
    </p>
  );

  return (
    <Dialog open={authOpen} onOpenChange={(open) => !open && closeAuth()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-2 border-edge sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-black">ورود / ثبت‌نام</DialogTitle>
          <DialogDescription>
            به مُنت‌آموز بپیوندید — کتابخانهٔ زندهٔ جزوه‌های درسی ایران.
          </DialogDescription>
        </DialogHeader>

        {authHint && <InfoNote>{authHint}</InfoNote>}

        <Tabs value={tab} onValueChange={(v) => { setTab(v as "login" | "register"); setError(null); setFieldErrors({}); }}>
          <TabsList className="grid h-auto w-full grid-cols-2 p-0">
            <TabsTrigger value="login" className="h-11 font-bold">ورود</TabsTrigger>
            <TabsTrigger value="register" className="h-11 font-bold">ثبت‌نام</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="pt-4">
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit("login");
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="login-email" className="text-sm font-black">ایمیل</Label>
                <Input
                  id="login-email"
                  dir="ltr"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    clearFieldError("loginEmail");
                  }}
                  aria-invalid={fieldErrors.loginEmail ? true : undefined}
                  aria-describedby={fieldErrors.loginEmail ? "login-email-error" : undefined}
                  className="h-11 border-2 bg-card md:h-10"
                />
                {fieldErrors.loginEmail && (
                  <p id="login-email-error" role="alert" className="text-xs font-bold text-danger">
                    {fieldErrors.loginEmail}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-password" className="text-sm font-black">رمز عبور</Label>
                <Input
                  id="login-password"
                  dir="ltr"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••"
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    clearFieldError("loginPassword");
                  }}
                  aria-invalid={fieldErrors.loginPassword ? true : undefined}
                  aria-describedby={fieldErrors.loginPassword ? "login-password-error" : undefined}
                  className="h-11 border-2 bg-card md:h-10"
                />
                {fieldErrors.loginPassword && (
                  <p id="login-password-error" role="alert" className="text-xs font-bold text-danger">
                    {fieldErrors.loginPassword}
                  </p>
                )}
              </div>
              <label className="mt-1 flex cursor-pointer items-center gap-2 text-sm font-bold text-muted-foreground">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="size-4 accent-primary"
                />
                مرا به خاطر بسپار (۳۰ روز)
              </label>
              {errorBox}
              <Button type="submit" disabled={busy} className="h-11 w-full border-2 border-edge font-black md:h-10">
                {busy && <Spinner />} ورود به حساب
              </Button>
              {demoCredentials && (
                <div className="border-2 border-gold bg-gold/10 p-3 text-xs leading-6 text-[#7a5c1e] max-lg:text-[#E8C97A]">
                  <span className="font-black">حساب نمونه برای تست:</span>{" "}
                  <span className="oeg-mono" dir="ltr">montajebii@montamooz.ir</span> با رمز{" "}
                  <span className="oeg-mono" dir="ltr">123456</span>
                </div>
              )}
            </form>
          </TabsContent>

          <TabsContent value="register" className="pt-4">
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit("register");
              }}
            >
              {/* P10 — honeypot: invisible to humans, irresistible to bots */}
              <div style={{ position: "absolute", left: "-9999px", opacity: 0 }} aria-hidden="true">
                <label>
                  Website (leave blank)
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={websiteHoneypot}
                    onChange={(e) => setWebsiteHoneypot(e.target.value)}
                  />
                </label>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-name" className="text-sm font-black">نام و نام‌خانوادگی</Label>
                <Input
                  id="reg-name"
                  placeholder="مثلاً: مریم منتظری"
                  value={regName}
                  onChange={(e) => {
                    setRegName(e.target.value);
                    clearFieldError("regName");
                  }}
                  aria-invalid={fieldErrors.regName ? true : undefined}
                  aria-describedby={fieldErrors.regName ? "reg-name-error" : undefined}
                  className="h-11 border-2 bg-card md:h-10"
                />
                {fieldErrors.regName && (
                  <p id="reg-name-error" role="alert" className="text-xs font-bold text-danger">
                    {fieldErrors.regName}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-email" className="text-sm font-black">ایمیل</Label>
                <Input
                  id="reg-email"
                  dir="ltr"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={regEmail}
                  onChange={(e) => {
                    setRegEmail(e.target.value);
                    clearFieldError("regEmail");
                  }}
                  aria-invalid={fieldErrors.regEmail ? true : undefined}
                  aria-describedby={fieldErrors.regEmail ? "reg-email-error" : undefined}
                  className="h-11 border-2 bg-card md:h-10"
                />
                {fieldErrors.regEmail && (
                  <p id="reg-email-error" role="alert" className="text-xs font-bold text-danger">
                    {fieldErrors.regEmail}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-password" className="text-sm font-black">رمز عبور</Label>
                <Input
                  id="reg-password"
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  placeholder="حداقل ۶ کاراکتر"
                  value={regPassword}
                  onChange={(e) => {
                    setRegPassword(e.target.value);
                    clearFieldError("regPassword");
                  }}
                  aria-invalid={fieldErrors.regPassword ? true : undefined}
                  aria-describedby={fieldErrors.regPassword ? "reg-password-error" : undefined}
                  className="h-11 border-2 bg-card md:h-10"
                />
                {fieldErrors.regPassword && (
                  <p id="reg-password-error" role="alert" className="text-xs font-bold text-danger">
                    {fieldErrors.regPassword}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm font-black">نقش شما</Label>
                <Select value={regRole} onValueChange={setRegRole}>
                  <SelectTrigger className="h-11 w-full border-2 bg-card font-medium md:h-10" aria-label="نقش">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>{role}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {errorBox}
              <p className="text-xs leading-6 text-muted-foreground">
                با ثبت‌نام، محتوای آموزشی شما تحت مجوز{" "}
                <span className="oeg-mono font-bold" dir="ltr">CC BY-SA 4.0</span> با حفظ نام
                مؤلف منتشر می‌شود، و{" "}
                <a
                  href="#/privacy"
                  onClick={closeAuth}
                  className="font-bold text-foreground underline underline-offset-4"
                >
                  حریم خصوصی
                </a>{" "}
                و{" "}
                <a
                  href="#/terms"
                  onClick={closeAuth}
                  className="font-bold text-foreground underline underline-offset-4"
                >
                  شرایط استفاده
                </a>{" "}
                را می‌پذیرید.
              </p>
              <Button type="submit" disabled={busy} className="h-11 w-full border-2 border-edge font-black md:h-10">
                {busy && <Spinner />} ایجاد حساب کاربری
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
