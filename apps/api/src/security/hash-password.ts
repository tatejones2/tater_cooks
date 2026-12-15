import { createInterface } from 'node:readline';
import { hashPassword } from './password';

/** Prompt for a password and print an APP_PASSWORD_HASH line. The password is never echoed or stored. */
async function main() {
  const fromArg = process.argv[2];
  let password = fromArg;
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const mutable = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    process.stdout.write('Choose a password for your cookbook: ');
    mutable._writeToOutput = () => {};
    password = await new Promise<string>((resolve) => rl.question('', (a) => resolve(a)));
    rl.close();
    process.stdout.write('\n');
  }
  if (!password || password.length < 10) {
    console.error('Please use at least 10 characters.');
    process.exit(1);
  }
  const hash = await hashPassword(password);
  console.log('\nAdd this line to your .env file:\n');
  // Dollar signs are quoted so shells and dotenv files keep them intact
  console.log(`APP_PASSWORD_HASH='${hash}'`);
}

void main();
