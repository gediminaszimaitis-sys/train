import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTokens } from '@/theme/theme-override';
import { useAuth } from '../data/auth';
import { validateSignIn, type SignInProblem } from '../domain/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted, useInputType } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** Email and password, no link by e-mail: on iPhone such a link would open in Safari, not in the installed app. */
export function LoginScreen({ relogin = false }: { relogin?: boolean }) {
  const tok = useTokens();
  const inputType = useInputType('body');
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

  const inputStyle = [styles.input, inputType, { color: tok.color.text, borderColor: tok.color.lineStrong, backgroundColor: tok.color.surface }];
  return (
    <Screen title={lt.auth.title}>
      <Muted>{relogin ? lt.auth.reloginIntro : lt.auth.intro}</Muted>
      <View style={styles.field}>
        <Text variant="smallStrong">{lt.auth.email}</Text>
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
        <Text variant="smallStrong">{lt.auth.password}</Text>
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
        <Notice tone="error" variant="smallStrong" role="alert">{lt.auth.errors[problem]}</Notice>
      ) : null}
      <Btn variant="primary" size={56} label={busy ? lt.auth.submitting : lt.auth.submit} disabled={busy} onPress={() => void submit()} />
      {relogin ? <Btn label={lt.auth.reloginBack} onPress={auth.closeLogin} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
});
