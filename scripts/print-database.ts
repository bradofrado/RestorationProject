/** Shows which database a script uses, without its password */
export const printDatabase = () => {
  // Creating a Prisma client has already loaded DATABASE_URL from .env
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const { host, pathname } = new URL(process.env.DATABASE_URL);
  console.log(`Database: ${host}${pathname}\n`);
};
