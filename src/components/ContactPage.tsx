import React, { useState } from 'react';
import { useAuth, useUser, SignInButton } from '@clerk/clerk-react';
import { getSupabaseClient } from '../supabaseClient';

export const ContactPage: React.FC = () => {
  const { getToken, userId } = useAuth();
  const { user, isSignedIn, isLoaded } = useUser();

  // --- STATE ---
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState(''); // the address the answer goes to, after sending

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

  // Verified identity comes ONLY from the Clerk session — never from user input
  const verifiedEmail = user?.primaryEmailAddress?.emailAddress || '';
  // Some accounts have no name: the email address is shown instead.
  const verifiedName = user?.fullName || user?.username || verifiedEmail;

  const showToast = (text: string, type: 'success' | 'error') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Hard gate: no signed-in user, no submission — even if someone
    // manipulates the DOM to reveal the form.
    if (!isSignedIn || !userId || !verifiedEmail) {
      showToast('Please sign in to send a message.', 'error');
      return;
    }

    if (!message.trim() || isSubmitting) return;

    setIsSubmitting(true);

    try {
      const token = (await getToken({ template: 'supabase' })) || '';
      const supabase = getSupabaseClient(token);

      const { error } = await supabase.from('contact_messages').insert([
        {
          name: verifiedName,
          email: verifiedEmail,
          message: message.trim(),
          user_id: userId, // Always linked to a real, verified account
        }
      ]);

      if (error) throw error;

      setSentTo(verifiedEmail);
      setMessage('');

    } catch (error) {
      console.error('Error sending message:', error);
      showToast('Your message was not sent. Please try again.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ animation: 'fadeInDown 0.3s ease-out', maxWidth: '800px', margin: '40px auto', padding: '0 20px', position: 'relative' }}>

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div style={{ position: 'fixed', top: '24px', left: '50%', transform: 'translateX(-50%)', backgroundColor: toast.type === 'success' ? '#10B981' : '#EF4444', color: '#ffffff', padding: '16px 32px', borderRadius: '9999px', fontWeight: '700', fontSize: '1.1rem', boxShadow: '0 10px 25px rgba(0,0,0,0.2)', zIndex: 9998, display: 'flex', alignItems: 'center', gap: '12px' }}>
          {toast.text}
        </div>
      )}

      <div className="soft-card" style={{ backgroundColor: '#ffffff', borderRadius: '32px', padding: 'clamp(24px, 6vw, 48px)', border: '1px solid #E2E8F0', boxShadow: '0 10px 30px rgba(0,0,0,0.02)' }}>

        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <div style={{ width: '64px', height: '64px', backgroundColor: '#EEF2FF', color: '#4F46E5', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
             <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
          </div>
          <h1 style={{ margin: '0 0 12px 0', fontSize: '2.4rem', color: '#0F172A', fontWeight: '800', letterSpacing: '-0.5px' }}>Contact Instructor</h1>
          <p style={{ color: '#64748B', fontSize: '1.1rem', margin: 0, lineHeight: '1.6' }}>Have a question about a recent lesson or your grades?<br/>Send a direct message to Dr. Chouit.</p>
        </div>

        {/* While Clerk is still loading, show nothing form-related to avoid a flash */}
        {!isLoaded ? (
          <div style={{ textAlign: 'center', color: '#94A3B8', padding: '40px 0', fontSize: '1.05rem' }}>
            Loading…
          </div>
        ) : !isSignedIn ? (

          /* ---------- GUEST VIEW: no form, just a sign-in prompt ---------- */
          <div style={{ textAlign: 'center', backgroundColor: '#F8FAFC', border: '2px dashed #E2E8F0', borderRadius: '20px', padding: '48px 32px' }}>
            <div style={{ width: '56px', height: '56px', backgroundColor: '#EEF2FF', color: '#4F46E5', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
            </div>
            <h2 style={{ margin: '0 0 10px 0', fontSize: '1.4rem', color: '#0F172A', fontWeight: '800' }}>Students only</h2>
            <p style={{ color: '#64748B', fontSize: '1.05rem', margin: '0 0 28px 0', lineHeight: '1.6', maxWidth: '420px', marginLeft: 'auto', marginRight: 'auto' }}>
              To keep messages secure and spam-free, please sign in to your Lit &amp; Learn account before contacting Dr. Chouit.
            </p>
            <SignInButton mode="modal">
              <button
                type="button"
                style={{ backgroundColor: '#4F46E5', color: '#ffffff', border: 'none', padding: '16px 36px', borderRadius: '16px', fontWeight: '700', fontSize: '1.1rem', cursor: 'pointer', boxShadow: '0 10px 20px rgba(79, 70, 229, 0.2)', transition: 'all 0.2s' }}
              >
                Sign in to send a message
              </button>
            </SignInButton>
          </div>

        ) : sentTo ? (

          /* ---------- SENT: stays on the screen, so nobody wonders if it worked ---------- */
          <div role="status" style={{ textAlign: 'center', backgroundColor: '#F0FDF7', border: '2px solid #BBF0D8', borderRadius: '20px', padding: '40px 28px' }}>
            <h2 style={{ margin: '0 0 10px 0', fontSize: '1.5rem', color: '#0F172A', fontWeight: '800' }}>Your message was sent</h2>
            <p style={{ color: '#475569', fontSize: '1.1rem', margin: '0 0 26px 0', lineHeight: '1.6', overflowWrap: 'anywhere' }}>Dr. Chouit will answer by email.<br/>Check your email: <strong>{sentTo}</strong></p>
            <button type="button" onClick={() => setSentTo('')} style={{ backgroundColor: '#ffffff', color: '#4F46E5', border: '2px solid #C7D2FE', padding: '14px 28px', borderRadius: '16px', fontWeight: '700', fontSize: '1.05rem', cursor: 'pointer' }}>Write another message</button>
          </div>

        ) : (

          /* ---------- STUDENT VIEW: verified identity, locked fields ---------- */
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* VERIFIED IDENTITY — pulled from the Clerk account, not typed */}
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 250px' }}>
                <label style={{ display: 'block', fontSize: '0.95rem', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Name</label>
                <input
                  type="text"
                  value={verifiedName}
                  readOnly
                  tabIndex={-1}
                  style={{ width: '100%', padding: '16px', borderRadius: '12px', border: '2px solid #F1F5F9', backgroundColor: '#F8FAFC', color: '#475569', fontSize: '1.05rem', outline: 'none', cursor: 'default' }}
                />
              </div>
              <div style={{ flex: '1 1 250px' }}>
                <label style={{ display: 'block', fontSize: '0.95rem', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Email</label>
                <input
                  type="email"
                  value={verifiedEmail}
                  readOnly
                  tabIndex={-1}
                  style={{ width: '100%', padding: '16px', borderRadius: '12px', border: '2px solid #F1F5F9', backgroundColor: '#F8FAFC', color: '#475569', fontSize: '1.05rem', outline: 'none', cursor: 'default' }}
                />
              </div>
            </div>
            <p style={{ margin: '-12px 0 0 4px', fontSize: '0.95rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
              Dr. Chouit will answer to this email address
            </p>

            <div>
              <label style={{ display: 'block', fontSize: '0.95rem', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Your Message</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="How can I help you today?"
                rows={6}
                maxLength={5000}
                aria-label="Your message"
                required
                style={{ width: '100%', padding: '16px', borderRadius: '12px', border: '2px solid #E2E8F0', backgroundColor: '#ffffff', color: '#0F172A', fontSize: '1.05rem', outline: 'none', resize: 'vertical', transition: 'border-color 0.2s' }}
                onFocus={(e) => e.target.style.borderColor = '#4F46E5'}
                onBlur={(e) => e.target.style.borderColor = '#E2E8F0'}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !message.trim()}
              style={{ marginTop: '10px', backgroundColor: '#4F46E5', color: '#ffffff', border: 'none', padding: '18px', borderRadius: '16px', fontWeight: '700', fontSize: '1.15rem', cursor: (isSubmitting || !message.trim()) ? 'not-allowed' : 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', opacity: (isSubmitting || !message.trim()) ? 0.7 : 1, transition: 'all 0.2s', boxShadow: '0 10px 20px rgba(79, 70, 229, 0.2)' }}
            >
              {isSubmitting ? 'Sending...' : 'Send Message'}
              {!isSubmitting && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>}
            </button>
          </form>
        )}

      </div>
    </div>
  );
};