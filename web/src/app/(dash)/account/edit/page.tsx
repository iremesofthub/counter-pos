"use client";

import { loginName } from "@/lib/login";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { MyPinCard } from "@/components/MyPinCard";
import { PageHeader } from "@/components/PageHeader";
import { ReportEmailCard } from "@/components/ReportEmail";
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
        description="Your name on receipts and the PIN that unlocks this till."
        action={<Link href="/account" className="btn"><ArrowLeft size={14} />Back to profile</Link>}
      />
      <div className="mx-auto max-w-xl space-y-4">
        {signedIn ? (
          <>
            <MyPinCard business={account.business} person={person} onSaved={() => { syncNow().catch(() => {}); }} />
            <ReportEmailCard />
            {switched && (
              <p className="card p-4 text-sm text-muted">
                You are using the till as <strong className="text-text">{me.name}</strong>. Name and PIN changes apply to the signed-in account, {loginName(account.email)}.
              </p>
            )}
          </>
        ) : (
          <p className="card p-4 text-muted">Connect this device and sign in to change your name and PIN.</p>
        )}
      </div>
    </>
  );
}
