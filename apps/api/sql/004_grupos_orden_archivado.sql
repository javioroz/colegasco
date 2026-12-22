-- Orden y archivado de los grupos en la página principal. Son de cada usuario, por eso van en su pertenencia.
ALTER TABLE memberships ADD COLUMN position integer, ADD COLUMN archived boolean NOT NULL DEFAULT false;
