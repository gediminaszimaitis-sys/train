import { Redirect } from 'expo-router';

/** TRAIN screens live under /train so they can later move into eatntrain unchanged. */
export default function Index() {
  return <Redirect href="/train" />;
}
