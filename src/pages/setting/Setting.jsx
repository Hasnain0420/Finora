
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { Trash2 } from "lucide-react";
import "./setting.css";

export default function Setting() {
  const navigate = useNavigate();

  const [showConfirmation, setShowConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Start fresh Google authentication.
  const handleGoogleReauthentication = async () => {
    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/dashboard/setting?deleteAccount=true`,
        queryParams: {
          prompt: "login",
        },
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    }
  };

  // Call the Edge Function.
  const handleDeleteAccount = async () => {
  setLoading(true);
  setError("");

  try {
    const { data, error } = await supabase.functions.invoke(
      "delete-account"
    );

    if (error) {
      console.error("Edge Function error:", error);

      if (error.context instanceof Response) {
        const response = error.context;
        const body = await response.json();

        console.log("HTTP Status:", response.status);
        console.log("Server response:", body);

        throw new Error(
          body.error || error.message
        );
      }

      throw error;
    }

    if (!data?.success) {
      throw new Error(data?.error || "Account deletion failed.");
    }

    await supabase.auth.signOut();
    navigate("/login", { replace: true });

  } catch (error) {
    console.error("Account deletion error:", error);
    setError(error.message || "Something went wrong.");
    setLoading(false);
  }
};

  // Detect Google OAuth redirect and complete deletion.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("deleteAccount") !== "true") return;

    // Remove the callback parameter from the URL.
    window.history.replaceState(
      {},
      document.title,
      window.location.pathname
    );

    const completeDeletion = async () => {
      setLoading(true);

      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error || !session) {
        setError("Authentication failed. Please try again.");
        setLoading(false);
        return;
      }

      await handleDeleteAccount();
    };

    completeDeletion();
  }, []);

  
return (
  <div className="setting_page">
    <div className="setting_header">
      <h1 className="report_page_title">Settings</h1>
      <p>Manage your account and preferences.</p>
    </div>

    <section className="setting_section">
      <div className="setting_section_header">
        <div className="setting_icon">
          <Trash2 size={21} strokeWidth={2} />
        </div>

        <h2>Account Management</h2>
      </div>

      <p className="setting_section_description">
        Permanently delete your Finora account and all associated
        transaction data. This action cannot be undone.
      </p>

      <button
        type="button"
        className="setting_delete_button"
        onClick={() => setShowConfirmation(true)}
        disabled={loading}
      >
        Delete Account
      </button>
    </section>

    {showConfirmation && (
      <div className="setting_modal_overlay">
        <div className="setting_modal">
          <div className="setting_icon">
          <Trash2 size={21} strokeWidth={2} />
        </div>

          <h2>Are you sure?</h2>

          <p>
            Your account and all associated transactions will be
            permanently deleted. This action cannot be undone.
          </p>

          <div className="setting_modal_actions">
            <button
              type="button"
              className="setting_cancel_button"
              onClick={() => setShowConfirmation(false)}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="button"
              className="setting_confirm_button"
              onClick={handleGoogleReauthentication}
              disabled={loading}
            >
              {loading ? "Please wait..." : "Continue with Google"}
            </button>
          </div>
        </div>
      </div>
    )}

    {loading && (
      <p className="setting_loading">
        Processing your request...
      </p>
    )}

    {error && (
      <p className="setting_error">
        {error}
      </p>
    )}
  </div>
);

}
