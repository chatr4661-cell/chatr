import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, ArrowLeft, ArrowRight, RefreshCw, CheckCircle, Eye, EyeOff, Lock } from 'lucide-react';
import { CountryCodeSelector } from './CountryCodeSelector';
import { useFirebasePhoneAuth } from '@/hooks/useFirebasePhoneAuth';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';

interface OTPInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
}

const OTPInput: React.FC<OTPInputProps> = ({ 
  length = 6, 
  value, 
  onChange, 
  onComplete,
  disabled 
}) => {
  const inputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

  // WebOTP API - Auto-read SMS on supported browsers (Chrome Android)
  React.useEffect(() => {
    if ('OTPCredential' in window) {
      const ac = new AbortController();
      navigator.credentials.get({
        // @ts-ignore - WebOTP API
        otp: { transport: ['sms'] },
        signal: ac.signal
      }).then((otp: any) => {
        if (otp?.code) {
          onChange(otp.code);
          onComplete?.(otp.code);
        }
      }).catch(() => {});
      
      return () => ac.abort();
    }
  }, [onChange, onComplete]);

  const handleChange = (index: number, inputValue: string) => {
    if (disabled) return;
    
    const digit = inputValue.replace(/\D/g, '').slice(-1);
    const newValue = value.split('');
    newValue[index] = digit;
    const result = newValue.join('').slice(0, length);
    onChange(result);

    if (digit && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    if (result.length === length && onComplete) {
      onComplete(result);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (disabled) return;
    
    if (e.key === 'Backspace' && !value[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (disabled) return;
    
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    onChange(pastedData);
    
    if (pastedData.length === length && onComplete) {
      onComplete(pastedData);
    }
  };

  return (
    <div className="flex gap-2 justify-center" onPaste={handlePaste}>
      {Array.from({ length }).map((_, index) => (
        <Input
          key={index}
          ref={(el) => (inputRefs.current[index] = el)}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[index] || ''}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          disabled={disabled}
          className={cn(
            "w-12 h-14 text-center text-xl font-bold",
            "border-2 rounded-xl transition-all duration-200",
            value[index] 
              ? "border-primary bg-primary/5" 
              : "border-muted-foreground/30 bg-background",
            disabled && "opacity-50 cursor-not-allowed"
          )}
          autoFocus={index === 0}
        />
      ))}
    </div>
  );
};

export const FirebasePhoneAuth: React.FC = () => {
  const {
    step,
    loading,
    error,
    countdown,
    checkPhoneAndProceed,
    verifyOTP,
    resendOTP,
    reset,
    phoneNumber: verifiedPhone,
  } = useFirebasePhoneAuth();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [otp, setOtp] = useState('');

  const handlePhonePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const countryDigits = countryCode.replace(/\D/g, '');
    let nationalDigits = phoneNumber.replace(/\D/g, '').replace(/^0+/, '');
    if (nationalDigits.startsWith(countryDigits) && nationalDigits.length > 10) {
      nationalDigits = nationalDigits.slice(countryDigits.length);
    }
    if (nationalDigits.length < 10) {
      setLocalError('Please enter a valid 10-digit phone number');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters');
      return;
    }

    const fullDigits = `${countryDigits}${nationalDigits}`;
    const syntheticEmail = `${fullDigits}@chatr.local`;
    setLocalLoading(true);

    try {
      if (authMode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: syntheticEmail,
          password,
        });
        if (signInError) {
          setLocalError(
            signInError.message.includes('Invalid login credentials')
              ? 'Incorrect phone number or password. New user? Switch to Create Account.'
              : signInError.message
          );
        }
      } else {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: syntheticEmail,
          password,
          options: {
            data: {
              phone_number: `+${fullDigits}`,
              phone_verified: false,
            },
          },
        });
        if (signUpError) {
          setLocalError(signUpError.message);
        } else if (signUpData?.user && !signUpData?.session) {
          setLocalError('Account created, but email confirmation is blocking login. Please use "Continue with Google" for instant access.');
        }
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setLocalLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setLocalLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth`,
        },
      });
      if (oauthError) {
        setLocalError(oauthError.message);
        setLocalLoading(false);
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Google sign-in failed');
      setLocalLoading(false);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const countryDigits = countryCode.replace(/\D/g, '');
    let nationalDigits = phoneNumber.replace(/\D/g, '').replace(/^0+/, '');
    if (nationalDigits.startsWith(countryDigits) && nationalDigits.length > 10) {
      nationalDigits = nationalDigits.slice(countryDigits.length);
    }
    const fullPhone = `+${countryDigits}${nationalDigits}`;

    if (nationalDigits.length < 7 || fullPhone.replace(/\D/g, '').length > 15) {
      return;
    }

    await checkPhoneAndProceed(fullPhone);
  };

  const handleOTPComplete = async (code: string) => {
    await verifyOTP(code);
  };

  const handleResend = async () => {
    setOtp('');
    await resendOTP();
  };

  const handleBack = () => {
    setOtp('');
    reset();
  };

  return (
    <>
      <div id="recaptcha-container" />

      <Card className="w-full bg-white/90 backdrop-blur-sm border-white/20 shadow-xl">
        <CardHeader className="space-y-2 pb-4">
          <CardTitle className="text-2xl font-bold text-foreground">
            {step === 'phone' ? 'Welcome' : 'Verify Phone'}
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            {step === 'phone' 
              ? 'Enter your phone number to continue' 
              : `Enter the 6-digit OTP sent to ${countryCode} ${phoneNumber}`}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Error Display */}
          {(localError || error) && (
            <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
              {localError || error}
            </div>
          )}

          {/* Phone Number + Password Input */}
          {step === 'phone' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-xl">
                <button
                  type="button"
                  onClick={() => { setAuthMode('signin'); setLocalError(null); }}
                  className={cn(
                    'py-2 text-sm font-medium rounded-lg transition-all',
                    authMode === 'signin'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode('signup'); setLocalError(null); }}
                  className={cn(
                    'py-2 text-sm font-medium rounded-lg transition-all',
                    authMode === 'signup'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handlePhonePasswordSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-sm font-medium text-foreground">
                    Phone Number
                  </Label>
                  <div className="flex gap-3">
                    <CountryCodeSelector
                      value={countryCode}
                      onChange={setCountryCode}
                    />
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="Your phone number"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 h-12 text-base bg-white border-2 border-gray-200 focus:border-primary rounded-xl transition-all"
                      required
                      autoFocus
                      maxLength={15}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password" className="text-sm font-medium text-foreground">
                    Password
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={authMode === 'signup' ? 'Create a password (min 6 chars)' : 'Enter your password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-12 pl-10 pr-10 text-base bg-white border-2 border-gray-200 focus:border-primary rounded-xl transition-all"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full h-12 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 text-white font-semibold text-base rounded-xl shadow-lg hover:shadow-xl transition-all"
                  disabled={localLoading || loading || phoneNumber.length < 10 || password.length < 6}
                >
                  {localLoading || loading ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      {authMode === 'signin' ? 'Signing in...' : 'Creating account...'}
                    </>
                  ) : (
                    <>
                      {authMode === 'signin' ? 'Sign In' : 'Create Account'}
                      <ArrowRight className="ml-2 h-5 w-5" />
                    </>
                  )}
                </Button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-2 text-muted-foreground">or</span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignIn}
                disabled={localLoading || loading}
                className="w-full h-12 rounded-xl font-medium"
              >
                <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.18 7.21 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.03 14.02c-.25-.73-.39-1.52-.39-2.32s.14-1.59.39-2.32V6.24H1.03C.37 7.56 0 9.04 0 10.7s.37 3.14 1.03 4.46l4-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.82 1.03 6.24l4 3.14c.98-2.94 3.73-5.13 6.97-5.13Z" />
                </svg>
                Continue with Google
              </Button>
            </div>
          )}

          {/* OTP Verification (New Users Only) */}
          {step === 'otp' && (
            <div className="space-y-5">
              <Button
                variant="ghost"
                onClick={handleBack}
                className="mb-2 hover:bg-muted/50 rounded-lg"
                disabled={loading}
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Change Number
              </Button>

              <div className="space-y-4">
                <OTPInput
                  length={6}
                  value={otp}
                  onChange={setOtp}
                  onComplete={handleOTPComplete}
                  disabled={loading}
                />

                {/* Resend Timer */}
                <div className="text-center">
                  {countdown > 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Resend OTP in <span className="font-semibold text-primary">{countdown}s</span>
                    </p>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={handleResend}
                      disabled={loading}
                      className="text-primary hover:text-primary/80"
                    >
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Resend OTP
                    </Button>
                  )}
                </div>
              </div>

              <Button
                onClick={() => handleOTPComplete(otp)}
                disabled={loading || otp.length < 6}
                className="w-full h-14 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 text-white font-semibold text-base rounded-xl shadow-lg hover:shadow-xl transition-all"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    Verify OTP
                    <CheckCircle className="ml-2 h-5 w-5" />
                  </>
                )}
              </Button>
            </div>
          )}

          {/* Removed syncing state - verification happens inline */}
        </CardContent>
      </Card>
    </>
  );
};
