import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getBlogPosts } from "@/lib/catalogue";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Journal", description: "Recipes, stories and ideas from the Dear and Daily kitchen.", alternates: { canonical: "/blog" } };

export default async function BlogIndex() {
  const posts = await getBlogPosts();
  return (
    <div className="container-page py-14">
      <p className="eyebrow">Journal</p>
      <h1 className="display-lg mt-3">Stories & recipes</h1>
      {posts.length === 0 ? (
        <p className="mt-10 text-ink-muted">No posts yet — check back soon.</p>
      ) : (
        <ul className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => (
            <li key={p.slug}>
              <Link href={`/blog/${p.slug}`} className="group block">
                <span className="relative block aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-blush">
                  {p.cover_image_url && <Image src={p.cover_image_url} alt="" fill sizes="(min-width:1024px) 33vw, 50vw" className="object-cover transition duration-700 group-hover:scale-105" />}
                </span>
                <span className="mt-4 block text-sm text-ink-muted">{formatDate(p.published_at)}</span>
                <span className="mt-1 block font-display text-2xl text-plum">{p.title}</span>
                {p.excerpt && <span className="mt-2 block text-ink-muted">{p.excerpt}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
