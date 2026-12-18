import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/use-theme';
import { useAuth } from '../data/auth';
import { validateSignIn, type SignInProblem } from '../domain/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted } from './ui';

/** Email and password, no link by e-mail: on iPhone such a link would open in Safari, not in the installed app. */
export function LoginScreen({ relogin = false }: { relogin?: boolean }) {
  const { colors } = useTheme();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(null);

  async function submit() {
    const local = validateSignIn(email, password);
    if (local) return setProblem(local);
    setProblem(null);
    setBusy(true);
    const result = await auth.signIn(email, password);
    setBusy(false);
    if (result) setProblem(result);
  }

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];
  return (
    <Screen title={lt.auth.title}>
      <Muted>{relogin ? lt.auth.reloginIntro : lt.auth.intro}</Muted>
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.text }]}>{lt.auth.email}</Text>
        <TextInput
          accessibilityLabel={lt.auth.email}
          aria-label={lt.auth.email}
          value={email}
          onChangeText={setEmail}
          inputMode="email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          style={inputStyle}
        />
      </View>
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.text }]}>{lt.auth.password}</Text>
        <TextInput
          accessibilityLabel={lt.auth.password}
          aria-label={lt.auth.password}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => void submit()}
          style={inputStyle}
        />
        <Btn label={showPassword ? lt.auth.hide : lt.auth.show} onPress={() => setShowPassword((v) => !v)} />
      </View>
      {problem ? (
        <Text accessibilityRole="alert" role="alert" style={[styles.error, { color: colors.danger }]}>{'⚠ ' + lt.auth.errors[problem]}</Text>
      ) : null}
      <Btn variant="primary" size={56} label={busy ? lt.auth.submitting : lt.auth.submit} disabled={busy} onPress={() => void submit()} />
      {relogin ? <Btn label={lt.auth.reloginBack} onPress={auth.closeLogin} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  error: { fontSize: 15, fontWeight: '600' },
});
