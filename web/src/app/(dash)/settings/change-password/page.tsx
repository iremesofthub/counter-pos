"use client";

import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useAccount } from "@/components/useMe";
import { pinPassword, validPin } from "@/lib/pin";
import { supabase } from "@/lib/supabase";

export default function ChangePasswordPage() {
  const account = useAccount();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function changePassword() {
    setNotice("");
    
    // Validate passwords
    if (!validPin(newPassword) && newPassword.length < 8) {
      setNotice("Enter a 4 to 6 digit PIN, or a password of 8 characters or more");
      return;
    }
    
    if (newPassword !== confirmPassword) {
      setNotice("New passwords do not match");
      return;
    }
    
    setBusy(true);
    
    try {
      // Update password via Supabase Auth
      const { error } = await supabase!.auth.updateUser({
        password: validPin(newPassword) ? pinPassword(newPassword) : newPassword
      });
      
      if (error) {
        setNotice(error.message);
      } else {
        setNotice("Password changed successfully!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Failed to change password");
    } finally {
      setBusy(false);
    }
  }

  if (!account) {
    return (
      <div className="p-8">
        <p className="text-muted">Loading...</p>
      </div>
    );
  }

  return (
    <>
      <PageHeader 
        crumb="Settings / Change Password" 
        title="Change Password" 
        description="Update your account password for security." 
      />
      
      <div className="max-w-md space-y-4">
        <section className="card space-y-4 p-6">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Update your password</h2>
            <p className="text-sm text-muted">
              Use a 4 to 6 digit PIN or a longer password.
            </p>
          </div>
          
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); changePassword(); }}>
            <label className="block space-y-1">
              <span className="font-medium">New password</span>
              <input
                className="field"
                type="password"
                placeholder="4 to 6 digit PIN or password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            
            <label className="block space-y-1">
              <span className="font-medium">Confirm new password</span>
              <input
                className="field"
                type="password"
                placeholder="Re-enter your new password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            
            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={busy || !newPassword || !confirmPassword}
            >
              {busy ? "Changing password..." : "Change password"}
            </button>
          </form>
          
          {notice && (
            <div
              role="alert"
              className={`rounded-lg p-3 text-sm ${
                notice.includes("successfully")
                  ? "bg-ok/10 text-ok"
                  : "bg-bad/10 text-bad"
              }`}
            >
              {notice}
            </div>
          )}
        </section>
        
        <section className="card space-y-2 p-4">
          <h3 className="font-medium">Password requirements</h3>
          <ul className="space-y-1 text-sm text-muted">
            <li>• A PIN of 4 to 6 digits, or at least 8 characters</li>
            <li>• Avoid using common words or phrases</li>
          </ul>
        </section>
      </div>
    </>
  );
}
