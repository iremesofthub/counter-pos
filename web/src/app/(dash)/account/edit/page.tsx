"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { MyPinCard } from "@/components/MyPinCard";
import { PageHeader } from "@/components/PageHeader";
import { ReportEmailCard } from "@/components/ReportEmail";
import { SignInCard } from "@/components/SignInCard";
import { useAccount, useCurrent } from "@/components/useMe";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";

export default function EditProfilePage() {
  const account = useAccount();
  const me = useCurrent();
  const person = me?.staff.find((p) => p.user_id === account?.userId);
  const signedIn = !!supabase && !!account;
  // Someone who only unlocked the till with a PIN still sees who the edit applies to.
  const switched = !!me && !!account && me.userId !== account.userId;

  return (
    <>
      <PageHeader
        title="Edit profile"
        description="Your name, PIN, password and Google sign-in."
        action={<Link href="/account" className="btn"><ArrowLeft size={14} />Back to profile</Link>}
      />
      <div className="mx-auto max-w-xl space-y-4">
        {!signedIn ? (
          <p className="card p-4 text-muted">Connect this device and sign in to change your name, PIN or password.</p>
        ) : switched ? (
          // Someone who borrowed the till must not change how its owner signs in.
          <p className="card p-4 text-muted">
            You are using the till as <strong className="text-text">{me.name}</strong>. Sign in with your own account to change your PIN or password.
          </p>
        ) : (
          <>
            <MyPinCard business={account.business} person={person} onSaved={() => { syncNow().catch(() => {}); }} />
            <SignInCard />
            <ReportEmailCard />
          </>
        )}
      </div>
    </>
  );
}
