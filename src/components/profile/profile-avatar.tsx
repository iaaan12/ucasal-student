import Image from "next/image";

export function ProfileAvatar({
  name,
  avatarUrl,
  size = 72,
}: {
  name: string;
  avatarUrl?: string;
  size?: number;
}) {
  if (avatarUrl) {
    return (
      <Image
        src={avatarUrl}
        alt={`Foto de ${name}`}
        width={size}
        height={size}
        className="profile-avatar"
        unoptimized
      />
    );
  }

  return (
    <span
      className="profile-avatar profile-avatar--fallback"
      style={{ width: size, height: size }}
      aria-label={`Inicial de ${name}`}
    >
      {name.trim().charAt(0).toLocaleUpperCase("es-AR")}
    </span>
  );
}
